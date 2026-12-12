const { getApp, getApps, initializeApp } = require('firebase/app');
const { getFirestore } = require('firebase/firestore/lite');

const firebaseConfig = {
  projectId: 'copper-source-z4cnq',
  appId: '1:1083971179543:web:8cd9ab93020544045ef852',
  apiKey: 'AIzaSyBapXUsclisFO4fCiGe7IgFeXWKEQoSjwY',
  authDomain: 'copper-source-z4cnq.firebaseapp.com',
  firestoreDatabaseId: 'ai-studio-c2f67a38-d8a8-411d-825f-b32ea49718c6',
  storageBucket: 'copper-source-z4cnq.firebasestorage.app',
  messagingSenderId: '1083971179543',
};

const app = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);

module.exports = {
  app,
  db,
  firebaseConfig,
};
