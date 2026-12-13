import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, reauthenticateWithPopup, onAuthStateChanged, signOut }
  from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js';
import { getFirestore, doc, getDoc } from 'https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js';
import { firebaseConfig } from './firebase-config.js';
import { createCloudGateway } from './cloud-gateway.js';

const overlay=document.getElementById('auth-overlay');
const message=document.getElementById('auth-message');
const signInButton=document.getElementById('auth-signin');
const signOutButton=document.getElementById('auth-signout');
const accountStatus=document.getElementById('account-status');
const accountIdentity=document.getElementById('account-identity');
const accountSignOutButton=document.getElementById('account-signout');
const domain='norsefoundry.com';
const ready = { resolved:false, user:null };
let onReady;
const readyPromise = new Promise(resolve=>{onReady=resolve;});
function show(text,login=false,logout=false){
  overlay.hidden=false; overlay.style.display='flex';message.textContent=text;
  signInButton.hidden=!login;signOutButton.hidden=!logout;
}
function allowed(user){
  return !!(user && user.emailVerified && String(user.email||'').toLowerCase().endsWith('@'+domain)
    && user.providerData.some(p=>p.providerId==='google.com'));
}
// The account badge is derived from Firebase Auth, never from cached task data.
// An unverified or unauthorized Google account never appears as signed in.
function updateAccountStatus(user) {
  if (!allowed(user)) {
    accountStatus.hidden=true;
    accountIdentity.textContent='';
    accountIdentity.removeAttribute('title');
    return;
  }
  const email=String(user.email||'');
  accountIdentity.textContent=email;
  accountIdentity.setAttribute('title',email);
  accountStatus.hidden=false;
}
const configured = !!(firebaseConfig.projectId && !firebaseConfig.projectId.includes('REPLACE_')
  && firebaseConfig.apiKey && !firebaseConfig.apiKey.includes('REPLACE_'));
if (!configured) {
  show('Firebase configuration is not filled in. See README.md.',false,false);
  window.boardBridge={getViewerId:()=>'',getBoard:async()=>{throw new Error('Firebase not configured.');}};
} else {
  const app=initializeApp(firebaseConfig),auth=getAuth(app),db=getFirestore(app);
  const provider=new GoogleAuthProvider();
  // hd is only a login hint; Firestore rules enforce the actual domain restriction.
  provider.setCustomParameters({hd:domain});
  const cloudGateway=createCloudGateway(db,()=>allowed(ready.user)?ready.user:null);
  const gmailScope='https://www.googleapis.com/auth/gmail.metadata';
  const gmailAccount='questmaster@norsefoundry.com';
  let gmailAccessToken='';
  async function authorizeGmailMetadata(){
    await readyPromise;
    const signed=ready.user;
    if(!allowed(signed)||String(signed.email||'').toLowerCase()!==gmailAccount)
      throw new Error('Gmail metadata is limited to the board-approved company account.');
    const metadataProvider=new GoogleAuthProvider();
    metadataProvider.addScope(gmailScope);
    metadataProvider.setCustomParameters({hd:domain,prompt:'consent'});
    // Explicit popup initiated by the user. No Gmail permission requested at
    // ordinary dashboard sign-in and no token ever stored or sent to Firebase.
    const result=await reauthenticateWithPopup(signed,metadataProvider);
    if(!allowed(result.user)||result.user.uid!==signed.uid||
       String(result.user.email).toLowerCase()!==String(signed.email).toLowerCase())
      throw new Error('The Gmail account must match the approved dashboard account.');
    const credential=GoogleAuthProvider.credentialFromResult(result);
    if(!credential?.accessToken)throw new Error('Google did not return a Gmail consent token.');
    gmailAccessToken=credential.accessToken;
    return {email:String(signed.email).toLowerCase(),scope:'metadata-only'};
  }
  async function readLinkedGmailMetadata(threadId){
    if(!gmailAccessToken)throw new Error('Click Connect Gmail metadata first.');
    if(!window.NFGmailCore)throw new Error('Gmail link parser is unavailable');
    const email=String(ready.user?.email||'').toLowerCase();
    if(!allowed(ready.user)||email!==gmailAccount)
      throw new Error('The approved Gmail session is no longer active');
    const id=String(threadId||'');
    // Parse validates characters, but never fetches arbitrary mailbox messages.
    window.NFGmailCore.canonical(id,email);
    const headers=['From','Subject','Date'];
    const params=new URLSearchParams({format:'metadata'});
    for(const value of headers)params.append('metadataHeaders',value);
    const response=await fetch('https://gmail.googleapis.com/gmail/v1/users/me/threads/'+
      encodeURIComponent(id)+'?'+params.toString(),{
      method:'GET',headers:{Authorization:'Bearer '+gmailAccessToken},
      cache:'no-store',credentials:'omit'
    });
    if(response.status===401){gmailAccessToken='';throw new Error('Gmail session expired. Reconnect to continue.');}
    if(response.status===404)throw new Error('This Gmail web link was not recognized as an API thread ID. Verify in Gmail or provide the API thread ID.');
    if(!response.ok){
      // The old generic 403 banner hid whether Gmail API was disabled, the
      // granted token lacked the requested scope, or an admin blocked access.
      // Expose only Google's standardized reason, never a raw error payload.
      const apiError=await response.json().catch(()=>({}));
      throw new Error(window.NFGmailCore.describeApiFailure(response.status,apiError));
    }
    const raw=await response.json();
    return window.NFGmailCore.summarizeThread(raw,email);
  }
  window.boardBridge={
    ...cloudGateway,
    getViewerId:()=>allowed(ready.user)?String(ready.user.uid||''):'',
    getViewerEmail:()=>allowed(ready.user)?String(ready.user.email||'').toLowerCase():'',
    authorizeGmailMetadata,readLinkedGmailMetadata,
    getBoard: async () => {
      await readyPromise;
      if(!allowed(ready.user)) throw new Error('Sign in with an approved Norse Foundry Google account.');
      const snapshot=await getDoc(doc(db,'board','current'));
      if(!snapshot.exists()) throw new Error('No live sync yet. Run Sync ClickUp in GitHub Actions after company approval.');
      return snapshot.data().payload;
    }
  };
  signInButton.addEventListener('click',()=>signInWithPopup(auth,provider).catch(e=>show(
    'Sign-in failed: '+(e.code||'Check your Google account and retry.'),true,false)));
  function signOutAndReload() {
    signOut(auth).then(()=>location.reload()).catch(e=>show(
      'Sign-out failed: '+(e.code||'Please retry.'),false,true));
  }
  signOutButton.addEventListener('click',signOutAndReload);
  accountSignOutButton.addEventListener('click',signOutAndReload);
  onAuthStateChanged(auth,user=>{
    if(!user||user.uid!==ready.user?.uid)gmailAccessToken='';
    ready.user=user;
    updateAccountStatus(user);
    if (!ready.resolved) {ready.resolved=true;onReady();}
    if (allowed(user)) {
      overlay.hidden=true;overlay.style.display='none';
      window.dispatchEvent(new Event('board-auth-ready'));
    } else if(user) {
      show('This account is not authorized. Use the approved Norse Foundry account.',false,true);
    } else show('Only authorized Norse Foundry accounts may read orders.',true,false);
  },e=>{
    updateAccountStatus(null);
    if(!ready.resolved){ready.resolved=true;onReady();}
    show('Authentication unavailable: '+(e.code||'Unknown error'),true,false);
  });
}
