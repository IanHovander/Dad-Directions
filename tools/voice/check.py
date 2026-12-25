import sys,json,glob,re,os,numpy as np,librosa,sherpa_onnx,soundfile as sf
S,D,w,n=sys.argv[1],sys.argv[2],int(sys.argv[3]),int(sys.argv[4]); P=json.load(open(D+'/phrases.json')); src=open(S+'/py/bank.py').read(); exec(src[src.index('def nz'):src.index('for k in ks')]); d=glob.glob(S+'/models/misc/*parakeet*/')[0]
asr=sherpa_onnx.OfflineRecognizer.from_transducer(encoder=d+'encoder.int8.onnx',decoder=d+'decoder.int8.onnx',joiner=d+'joiner.int8.onnx',tokens=d+'tokens.txt',num_threads=1,model_type='nemo_transducer')
for k in json.load(open(D+'/clips.json'))[w::n]:
    x,sr=librosa.load(f'{D}/{k}.mp3',sr=16000); st=asr.create_stream(); st.accept_waveform(16000,np.concatenate([np.zeros(4000,'float32'),x,np.zeros(6000,'float32')])); asr.decode_stream(st); e=wer(nz(P[k]),nz(st.result.text))
    e_=np.sqrt(np.convolve(x**2,np.ones(800)/800,'same')); lv=20*np.log10(np.sqrt((x[e_>e_.max()*.2]**2).mean())); print(k,e,round(len(x)/16000,2),round(lv,1),round(float(np.abs(x).max()),2),'|',st.result.text if e else '')
