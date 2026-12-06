/**
 * Admin dashboard configuration — Phase 1
 * Update MANAGEMENT_API_BASE to your deployed management server.
 * Firebase web config must match the production MyJournal+ project.
 */
window.MJ_ADMIN_CONFIG = {
  // Public Firebase web config (same project as the main app)
  firebase: {
    apiKey: 'AIzaSyAtzbIZvFLQM65QhOwph0PFpO9vOYcYUdE',
    authDomain: 'myjournal-plus.firebaseapp.com',
    projectId: 'myjournal-plus',
    storageBucket: 'myjournal-plus.firebasestorage.app',
    messagingSenderId: '288260274583',
    appId: '1:288260274583:web:9c40aafed9ab9fa30e6cd2',
    measurementId: 'G-MXJ84MJGTR',
  },

  // Management server base URL (no trailing slash)
  // Local: http://localhost:4050
  // Production: set to your deployed management server origin
  managementApiBase: 'https://myjournalplus-management.vercel.app',
};
