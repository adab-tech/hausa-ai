"""Offline Murya A/B preparation. Python 3.10+, numpy, scipy, ffmpeg with loudnorm.
python saurara_bench.py --out results file1.wav file2.wav
Input: mono PCM16. Outputs are new review copies. Never modifies production.
"""
import argparse, hashlib, json, math, subprocess, time
from pathlib import Path
import numpy as np
from scipy.io import wavfile
from scipy.signal import correlate

def meter(path):
    p = subprocess.run(['ffmpeg','-hide_banner','-nostdin','-i',str(path),
                        '-af','loudnorm=print_format=json','-f','null','-'],
                       capture_output=True,text=True,check=True)
    m, _ = json.JSONDecoder().raw_decode(p.stderr[p.stderr.rindex('{'):])
    i, peak = (float(m[k]) for k in ('input_i','input_tp'))
    if not math.isfinite(i+peak):
        raise ValueError('Silence or too short for integrated measurement')
    return dict(lufs=i, true_peak_dbtp=peak)

def contour(x,sr):
    # Rough autocorrelation pitch QC on aligned frames. No tone labels inferred.
    frame,hop = round(sr*.05),round(sr*.01)
    a,b = math.ceil(sr/420),math.floor(sr/65)
    out = []
    for k in range(0,len(x)-frame+1,hop):
        w=x[k:k+frame]
        w=w-w.mean()
        lag=np.nan
        if np.mean(w*w)>1e-10:
            ac=correlate(w,w,method='fft')[frame-1:]
            j=int(np.argmax(ac[a:b+1]))+a
            if ac[j]>.40*ac[0]:
                lag=j
        out.append(sr/lag)
    return np.array(out)

def trim(x,sr):
    # Retain internal pauses. Preserve lead-in and release around low-level consonants.
    hop=round(.01*sr)
    frames=np.pad(x,(0,(-len(x))%hop)).reshape(-1,hop)
    active=np.flatnonzero(np.mean(frames**2,axis=1)>10**(-55/10))
    if not active.size:
        raise ValueError('No detectable speech')
    start=max(0,int(active[0]-15)*hop)
    stop=min(len(x),int(active[-1]+26)*hop)
    return start,stop

def pcm(x):
    if np.max(np.abs(x))>=1:
        raise ValueError('Full-scale excursion')
    return np.rint(x*32767).astype(np.int16)

def process(path,out,target,cap):
    start=time.perf_counter()
    sr,raw=wavfile.read(path)
    if raw.dtype!=np.int16 or raw.ndim!=1 or sr<16000:
        raise ValueError('Expected 16-bit mono PCM at >=16 kHz')
    x=raw.astype(float)/32768
    i,j=trim(x,sr)
    core=x[i:j]
    folder=out/path.stem
    folder.mkdir(exist_ok=False)
    basis=folder/'trimmed.wav'
    wavfile.write(basis,sr,raw[i:j])
    before,active=meter(path),meter(basis)
    # One gain value. No pitch shift, compression, EQ, resampling or internal cuts.
    gain=min(target-active['lufs'],cap-.10-active['true_peak_dbtp'],12.)
    y=pcm(core*10**(gain/20))
    dest=folder/'matched.wav'
    wavfile.write(dest,sr,y)
    after=meter(dest)
    sr2,readback=wavfile.read(dest)
    z=readback.astype(float)/32768
    f,g=contour(core,sr),contour(z,sr2)
    both=np.isfinite(f)&np.isfinite(g)
    drift=float(np.percentile(abs(1200*np.log2(g[both]/f[both])),95)) if both.any() else None
    corr=float(np.corrcoef(core,z)[0,1])
    checks=dict(loudness=abs(after['lufs']-target)<=.5,
                headroom=after['true_peak_dbtp']<=cap,
                no_rails=bool(np.max(np.abs(readback.astype(float)))<32767),
                timebase=sr==sr2 and len(core)==len(z),
                contour=drift is not None and drift<=5 and int(both.sum())>=10,
                waveform=corr>=.9999)
    return dict(file=path.name,sha256=hashlib.sha256(path.read_bytes()).hexdigest(),
                rate=sr,seconds=round(len(x)/sr,3),removed_start_ms=round(1000*i/sr),
                removed_end_ms=round(1000*(len(x)-j)/sr),before=before,trimmed=active,
                gain_db=round(gain,2),matched=after,aligned_correlation=round(corr,8),
                paired_voiced_frames=int(both.sum()),p95_pitch_drift_cents=drift,
                source_rail_samples=int(np.count_nonzero((raw==32767)|(raw==-32768))),
                checks=checks,passed=all(checks.values()),analysis_seconds=round(time.perf_counter()-start,3))

if __name__=='__main__':
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('input',type=Path,nargs='+')
    ap.add_argument('--out',type=Path,required=True)
    ap.add_argument('--target',type=float,default=-18.)
    ap.add_argument('--cap',type=float,default=-1.5)
    args=ap.parse_args()
    if not -30<=args.target<=-12 or not -6<=args.cap<=-1:
        ap.error('Target -30 to -12, true-peak ceiling -6 to -1')
    args.out.mkdir(parents=True,exist_ok=False)
    results=[]
    for source in args.input:
        try:
            result=process(source,args.out,args.target,args.cap)
        except (ValueError,OSError,subprocess.SubprocessError) as err:
            result=dict(file=source.name,passed=False,error=str(err))
        results.append(result)
        print(json.dumps(result,allow_nan=False))
    report=dict(target_lufs=args.target,ceiling_dbtp=args.cap,clips=results)
    (args.out/'metrics.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
    raise SystemExit(0 if all(r['passed'] for r in results) else 1)
