'use client';
import {DriveSkeleton} from './DriveSkeleton';

import {useEffect,useRef,useState} from 'react';
import {isNative,nativeCall} from './client';
import {AccountHeader} from './account-ui';
import {Button,Icon,Notice} from './ui';
import {useProgramLoad} from './AccountPrograms';
import {refreshPrograms,useProgramAction} from './program-client';
export type PhotoStatus={status:string;version:number;hasApprovedPhoto:boolean;hasPendingPhoto:boolean;submittedAt:string|null;reviewReason:string|null};
type Detector={detect:(source:HTMLVideoElement)=>Promise<unknown[]>};
type CameraWindow=Window&{FaceDetector?:new(options:{fastMode:boolean;maxDetectedFaces:number})=>Detector};
export default function ProfilePhoto({onExit}:{onExit:()=>void}){
 const load=useProgramLoad<{photo:PhotoStatus}>('/v1/drive/profile/photo'),action=useProgramAction(),[stage,setStage]=useState('intro'),[stream,setStream]=useState<MediaStream|null>(null),[videoReady,setVideoReady]=useState(false),[facing,setFacing]=useState<'user'|'environment'>('user'),[faceCount,setFaceCount]=useState<number|null>(null),[detecting,setDetecting]=useState(false),[capture,setCapture]=useState<{data:string;contentType:string;capturedAt:string;uploadId:string}|null>(null),[consent,setConsent]=useState(false);
 const video=useRef<HTMLVideoElement>(null),file=useRef<HTMLInputElement>(null),cameraVersion=useRef(0),current=useRef<MediaStream|null>(null),cameraAllowed=useRef(false);
 const photo=load.data?.photo;
 useEffect(()=>()=>{cameraVersion.current++;current.current?.getTracks().forEach(track=>track.stop());},[]);
 useEffect(()=>{
  if(!stream||stage!=='camera'||!video.current)return;let stop=false,inflight=false;
  const element=video.current;element.srcObject=stream;
  void element.play().then(()=>{if(!stop)setVideoReady(true);}).catch(()=>{if(!stop)action.setError('Camera preview could not start. Use your phone camera or retry.');});
  let detector:Detector|null=null;
  try{const Factory=(window as CameraWindow).FaceDetector;if(Factory){detector=new Factory({fastMode:true,maxDetectedFaces:2});setDetecting(true);}else setDetecting(false);}catch{setDetecting(false);}
  const timer=setInterval(()=>{if(stop||!detector||inflight||element.readyState<2)return;inflight=true;void detector.detect(element).then(faces=>{if(!stop)setFaceCount(faces.length);}).catch(()=>{if(!stop){setDetecting(false);detector=null;}}).finally(()=>{inflight=false;});},400);
  return()=>{stop=true;clearInterval(timer);stream.getTracks().forEach(track=>track.stop());};
 },[stream,stage]);
 function stopCamera(){current.current?.getTracks().forEach(track=>track.stop());current.current=null;setStream(null);setVideoReady(false);}
 async function permission(){if(isNative())await nativeCall('cameraPermission');cameraAllowed.current=true;}
 function phoneCamera(){if(isNative()&&!cameraAllowed.current){void action.run(async()=>{await permission();if(action.alive.current)action.setNotice('Camera access is ready. Tap Use phone camera to continue.');});return;}file.current?.click();}
 async function start(nextFacing=facing){
  const version=++cameraVersion.current;stopCamera();action.setError('');setFaceCount(null);setStage('camera');setFacing(nextFacing);
  try{
   await permission();if(!navigator.mediaDevices?.getUserMedia)throw Error('Live camera needs a supported secure browser. You can use your phone camera instead.');
   const media=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:nextFacing},width:{ideal:960},height:{ideal:960}}});
   if(!action.alive.current||version!==cameraVersion.current){media.getTracks().forEach(track=>track.stop());return;}current.current=media;setStream(media);
  }catch(cause){if(action.alive.current&&version===cameraVersion.current)action.setError(cause instanceof Error?cause.message:'Allow camera permission, then retry.');}
 }
 function take(){
  const element=video.current;if(!element||!videoReady||detecting&&faceCount!==1)return;
  const width=element.videoWidth,height=element.videoHeight;if(!width||!height){action.setError('Wait for the camera preview.');return;}
  const side=Math.min(width,height),canvas=document.createElement('canvas');canvas.width=canvas.height=Math.min(side,960);const context=canvas.getContext('2d');if(!context)return;
  context.drawImage(element,(width-side)/2,(height-side)/2,side,side,0,0,canvas.width,canvas.height);
  const data=canvas.toDataURL('image/jpeg',.9).split(',')[1];if(!data)return;
  setCapture({data,contentType:'image/jpeg',capturedAt:new Date().toISOString(),uploadId:crypto.randomUUID()});stopCamera();setStage('preview');setConsent(false);
 }
 async function readCameraFile(selected:File){
  if(selected.size>4*1024*1024||!['image/jpeg','image/png','image/webp'].includes(selected.type)){action.setError('Choose a JPEG, PNG or WebP camera photo up to 4 MB.');return;}
  await action.run(async()=>{const data=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]||'');reader.onerror=()=>reject(Error('Could not read this camera photo.'));reader.readAsDataURL(selected);});if(action.alive.current){stopCamera();setCapture({data,contentType:selected.type,capturedAt:new Date().toISOString(),uploadId:crypto.randomUUID()});setConsent(false);setStage('preview');}});
 }
 const exit=()=>{if(action.busy)return;cameraVersion.current++;stopCamera();if(stage==='intro')onExit();else{setStage('intro');setCapture(null);}};
 return <section className="da-page da-photo-page"><AccountHeader title={stage==='camera'?'Take a selfie':stage==='preview'?'Review your selfie':'Profile photo'} onBack={exit}/><div className="da-body">
 {action.error&&<Notice error>{action.error}</Notice>}{action.notice&&<Notice>{action.notice}</Notice>}{load.error&&<><Notice error>{load.error}</Notice><Button secondary onClick={load.reload}>Retry photo status</Button></>}
 {stage==='intro'&&<><div className="da-selfie-symbol"><Icon name="user"/><span><Icon name="shield"/></span></div><h2>Add a clear photo of yourself</h2><p className="da-intro">Use a recent selfie with your face clearly visible. Your photo is reviewed before it receives a verified-photo badge.</p>{load.loading&&!photo&&<DriveSkeleton label="Loading photo status" shape="profile" rows={1}/>}{photo&&<div className="da-card da-photo-status"><strong>{photo.status==='PENDING_REVIEW'?'Selfie awaiting review':photo.hasApprovedPhoto?'Profile photo verified':photo.status==='REJECTED'?'Please take another selfie':'Ready for your selfie'}</strong>{photo.reviewReason&&<p>{photo.reviewReason}</p>}{photo.hasApprovedPhoto&&photo.hasPendingPhoto&&<p>Your current approved photo stays visible while the replacement is reviewed.</p>}</div>}<ul className="da-photo-tips"><li>Face the camera in good lighting.</li><li>Keep your face inside the circle.</li><li>Remove anything that hides your face.</li></ul><Button disabled={!photo||action.busy} onClick={()=>void start()}>{photo?.hasApprovedPhoto?'Take a new selfie':'Take a selfie'}</Button><p className="da-help-text">This is profile-photo review. It does not replace BazID identity or financial verification.</p></>}
 {stage==='camera'&&<><div className={'da-camera-frame'+(detecting&&faceCount!==1?' invalid':'')}><video ref={video} muted playsInline autoPlay aria-label="Selfie camera preview" style={{transform:facing==='user'?'scaleX(-1)':undefined}}/>{!videoReady&&<p>Opening camera…</p>}{videoReady&&detecting&&faceCount!==1&&<span className="da-face-warning">{faceCount===0?'No face detected':faceCount!==null&&faceCount>1?'Keep only your face in view':'Checking face position…'}</span>}</div><p className="da-selfie-instruction">Take a clear photo of your face.</p><div className="da-camera-controls"><button type="button" aria-label="Switch camera" disabled={action.busy} onClick={()=>void start(facing==='user'?'environment':'user')}><Icon name="refresh"/></button><button type="button" className="da-shutter" aria-label="Take selfie" disabled={!videoReady||detecting&&faceCount!==1} onClick={take}><span/></button><button type="button" aria-label="Retry camera" onClick={()=>void start()}><Icon name="camera"/></button></div><Button secondary disabled={action.busy} onClick={phoneCamera}>Use phone camera</Button><input hidden ref={file} type="file" accept="image/jpeg,image/png,image/webp" capture="user" aria-label="Phone selfie camera" onChange={e=>{const selected=e.target.files?.[0];e.target.value='';if(selected)void readCameraFile(selected);}}/><p className="da-help-text">A clear capture is still reviewed before approval.</p></>}
 {stage==='preview'&&capture&&<><img className="da-selfie-preview" alt="Your selfie preview" src={'data:'+capture.contentType+';base64,'+capture.data}/><label className="da-check-row"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>I agree to submit this selfie privately for my Drive profile-photo review.</span></label><Button disabled={!consent||action.busy||!photo} onClick={()=>void action.run(async()=>{await action.write('/v1/drive/profile/photo',{...capture,version:photo!.version,consent:true});if(action.alive.current){setCapture(null);setStage('intro');action.setNotice('Selfie submitted for review. Your photo is not marked verified until approved.');refreshPrograms();}})}>{action.busy?'Submitting…':'Submit selfie'}</Button><Button secondary disabled={action.busy} onClick={()=>void start()}>Retake selfie</Button></>}
 </div></section>;
}
