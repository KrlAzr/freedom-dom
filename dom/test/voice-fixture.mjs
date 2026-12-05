// macOS-only fixture; writes speech to a file, never records the microphone.
import {execFileSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
await mkdir('artifacts',{recursive:true});
execFileSync('say',['-v','Samantha','-o','artifacts/voice-test.aiff','I service air conditioners in Rawang. I have serviced home air conditioners for two years. I am available every Saturday morning. My minimum price is one hundred and twenty Malaysian ringgit per task. Please draft my worker profile.']);
execFileSync('afconvert',['-f','WAVE','-d','LEI16@48000','artifacts/voice-test.aiff','artifacts/voice-test.wav']);
execFileSync('python3',['-c',`import wave
p='artifacts/voice-test.wav'
with wave.open(p,'rb') as w:
 params=w.getparams();data=w.readframes(w.getnframes())
with wave.open(p,'wb') as w:
 w.setparams(params);w.writeframes(b'\\0'*(12*params.framerate*params.nchannels*params.sampwidth)+data)
`]);
console.log('Created spoken fixture with 12 seconds of connection padding.');
