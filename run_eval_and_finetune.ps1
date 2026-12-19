# Eval + finetune orchestration for Hausa AI
$ErrorActionPreference = "Stop"
$RepoRoot = $PSScriptRoot
Set-Location $RepoRoot
$env:PYTHONIOENCODING = "utf-8"

$PythonCandidates = @(
    (Join-Path $RepoRoot ".venv\Scripts\python.exe"),
    "C:\Users\Adamu\Desktop\HAUSA AI\.venv\Scripts\python.exe",
    "python"
)
$Python = $PythonCandidates | Where-Object { $_ -eq "python" -or (Test-Path $_) } | Select-Object -First 1

# An explicit Qwen check must not invoke post_train.ps1 or a speech GPU.
$Builder = Join-Path $RepoRoot "utils\build_robinson_sft.py"
$Trainer = Join-Path $RepoRoot "finetune_llm_modal.py"
$Review = Join-Path $RepoRoot "data\processed\robinson\qwen_review.json"
if ($args -contains "--finetune-llm") {
    Write-Host "Qwen smoke run only. Checking the reviewed bundle before contacting Modal."
    & $Python $Trainer --train-smoke
    if ($LASTEXITCODE -ne 0) { throw "Qwen smoke run failed." }
    return
}
if (-not (Test-Path $Review)) {
    & $Python $Builder
    if ($LASTEXITCODE -ne 0) { throw "Cannot build review file." }
}
if ($args -contains "--qwen-only") {
    Write-Host "Draft review file at $Review"
    return
}
& "$RepoRoot\post_train.ps1"
Push-Location (Join-Path $RepoRoot "backend")
try {
    & $Python -m pytest -q --no-cov
    if ($LASTEXITCODE -ne 0) { throw "Backend tests failed." }
} finally {
    Pop-Location
}
Write-Host "See docs/qwen_recovery.md for the independent Qwen checks."
