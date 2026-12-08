
import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getFunctions } from 'firebase/functions';

const firebaseConfig = {
  apiKey: "AIzaSyADXsd9RRb5EUk_JLXVspcTWaNi0b2Zck0",
  authDomain: "avl-telecom.firebaseapp.com",
  projectId: "avl-telecom",
  storageBucket: "avl-telecom.appspot.com",
  messagingSenderId: "54473960749",
  appId: "1:54473960749:web:04c60eb4d2b696d09bf7a4",
  measurementId: "G-Q2LX2KYYZ6"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Cache persistente multi-abas no Firestore reduz drasticamente leituras repetidas ao trocar de tela/chat
let firestoreInstance: Firestore;
try {
  firestoreInstance = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({
      tabManager: persistentMultipleTabManager(),
    }),
  });
} catch {
  firestoreInstance = getFirestore(app);
}

// Initialize Firebase Authentication and get a reference to the service
export const auth = getAuth(app);
export const db = firestoreInstance;
export const storage = getStorage(app);
export const functions = getFunctions(app);
export const googleProvider = new GoogleAuthProvider();

// WhatsApp API configuration (CallMeBot)
export const WHATSAPP_API_KEY = import.meta.env.VITE_WHATSAPP_API_KEY || '';
export const WHATSAPP_API_URL = 'https://api.callmebot.com/whatsapp.php';

export default {db, auth, storage, googleProvider, functions};
//         <div className="flex items-center justify-between">
