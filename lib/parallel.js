// Productive, deliberately closed grammar. Never guess an unparsed clause.
// These families are development cases, not held-out model evaluation.
const subjects = [
  // English, noun, habitual, completed, future, subjunctive, singular
  ['children','Yara','suna','sun','za su','su',false],
  ['students','Ɗalibai','suna','sun','za su','su',false],
  ['girls','Ƴan mata','suna','sun','za su','su',false],
  ['boys','Yara maza','suna','sun','za su','su',false],
  ['we','','muna','mun','za mu','mu',false],
  ['they','','suna','sun','za su','su',false],
  ['I','','ina','na','zan','in',false],
  ['she','','tana','ta','za ta','ta',true],
  ['he','','yana','ya','zai','ya',true]
];
const skills = new Map([
  ['read','karatu'],['write','rubutu'],['read and write','karatu da rubutu'],
  ['write and read','rubutu da karatu'],['count','ƙidaya'],['sew','ɗinki'],
  ['cook','girki'],['swim','iyo']
]);
const ha = new Map();
const en = new Map();
function key(s) {
  return s.trim().normalize('NFC').replace(/\s+/g,' ').replace(/\.$/,'').toLowerCase();
}
function add(source, target) {
  const answer = target.charAt(0).toUpperCase() + target.slice(1) + '.';
  ha.set(key(source),answer);
  en.set(key(answer),source.charAt(0).toUpperCase() + source.slice(1) + '.');
}
for (const [subject,noun,usual,past,future,sub,singular] of subjects) {
  for (const [verb,aux,move] of [[singular?'goes':'go',usual,'zuwa'],['went',past,'je'],['will go',future,'je']]) {
    for (const [destination,place] of [['to the market','kasuwa'],['to the hospital','asibiti'],['home','gida'],['to the farm','gona'],['to the office','ofis'],['to the library','ɗakin karatu']]) {
      const phrase = [noun,aux,move,place].filter(Boolean).join(' ');
      add(subject+' '+verb+' '+destination,phrase);
      for (const [activity,action] of [['read','karanta littafi'],['work','yi aiki'],['rest','huta'],['eat','ci abinci'],['drink water','sha ruwa'],['buy food','sayi abinci'],['study','yi karatu']]) {
        const purpose = activity === 'read' ? 'read a book' : activity;
        add(subject+' '+verb+' '+destination+' to '+purpose,phrase+' domin '+sub+' '+action);
      }
    }
    const src = subject+' '+verb+' to school';
    const dst = [noun,aux,move,'makaranta'].filter(Boolean).join(' ');
    add(src,dst);
    for (const [skill,word] of skills) {
      add(src+' to learn to '+skill,dst+' domin '+sub+' koyi '+word);
      add(src+' to learn how to '+skill,dst+' domin '+sub+' koyi '+word);
    }
  }
}
// Closed purchase clauses. Keep definite and indefinite objects distinct.
for (const [who,positive,negative] of [
  ['I','Na','Ban'],['She','Ta','Ba ta'],['He','Ya','Bai'],
  ['We','Mun','Ba mu'],['They','Sun','Ba su']
]) {
  for (const [number,count] of [['two','biyu'],['three','uku'],['four','huɗu'],['five','biyar']]) {
    for (const [article,noun] of [['','littattafai'],['the ','littattafan nan']]) {
      for (const [when,time] of [['',''],[' yesterday',' jiya']]) {
        const object = article+number+' books'+when;
        const words = ' sayi '+noun+' '+count;
        add(who+' bought '+object,positive+words+time);
        add(who+' did not buy '+object,negative+words+' ba'+time);
      }
    }
  }
}

// Development examples for native review. Match complete clauses only.
// Do not generalize ci to a literal verb substitution.
for (const [subject,pronoun] of [['She','Ta'],['He','Ya'],['We','Mun'],['They','Sun']]) {
  for (const [english,hausa] of [
    ['ate food','ci abinci'],['passed the exam','ci jarabawa'],
    ['won the election','ci zaɓe'],['won the match','ci wasa']
  ]) add(subject+' '+english,pronoun+' '+hausa);
}
for (const [english,hausa] of [
  ['The moon has risen','Wata ya fito'],
  ['A month has passed','Wata ɗaya ya wuce'],
  ['It rained yesterday','An yi ruwan sama jiya'],
  ['The water is cold','Ruwan yana da sanyi'],
  ['We have not had drinking water since yesterday','Ba mu samu ruwan sha ba tun jiya'],
  ['She gave me a book','Ta ba ni littafi'],
  ['She did not give me a book','Ba ta ba ni littafi ba']
]) add(english,hausa);

// Closed clauses. Preserve the reading of gari under changes of subject and time.
for (const [who,subject,negative] of [
  ['I','Na','Ban'],['She','Ta','Ba ta'],['He','Ya','Bai'],
  ['We','Mun','Ba mu'],['They','Sun','Ba su']
]) {
  for (const [enTime,haTime] of [['',''],[' yesterday',' jiya'],[' at night',' da dare']]) {
    for (const [past,base,haVerb] of [
      ['bought flour at the market','buy flour at the market','sayi gari a kasuwa'],
      ['arrived in town','arrive in town','isa gari']
    ]) {
      add(who+' '+past+enTime,subject+' '+haVerb+haTime);
      add(who+' did not '+base+enTime,negative+' '+haVerb+' ba'+haTime);
    }
  }
}

export function localTranslation(text, target) {
  if (target !== 'ha' && target !== 'en') return;
  return (target === 'ha' ? ha : en).get(key(text));
}

export function parseTranslation(text) {
  const match = text.trim().match(/^(?:please\s+)?(?:translate(?:\s+from\s+(?:english|hausa))?\s+(?:in(?:to)?|to)|fassara(?:\s+(?:wannan|wannan rubutu))?\s+zuwa)\s+(?:harshen\s+)?(hausa|english|turanci)(?:\s*[:–-]\s*|\s+)([\s\S]+)$/iu);
  if (!match) return;
  return {target:match[1].toLowerCase()==='hausa'?'ha':'en',source:match[2].trim()};
}
