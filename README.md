# Study Library

A personal, cloud-based college document library built with React, TypeScript, Tailwind CSS, Express, and the **Google Drive API**.

All uploaded study materials (PDFs, PowerPoint decks, Word documents, spreadsheets, images, and notes) are stored permanently inside a dedicated **Study Library** folder in your personal Google Drive—never permanently saved on your laptop, phone, or local server disk.

---

## Key Features

- **Direct Google Drive Cloud Storage**: Browser-to-Drive resumable uploads with live progress bars, retry, and cancel controls. Safe to delete original files from your laptop or phone after upload.
- **In-App Document Preview First**:
  - **PDF**: Built-in `pdfjs-dist` canvas viewer with multi-page navigation, zoom in/out, fullscreen mode, in-document text search, keyboard navigation, and optional switch to Google Drive's embedded viewer.
  - **PowerPoint / Word / Excel**: Google Drive embedded preview with fullscreen support and one-click Open in Drive / Download fallbacks.
  - **Images**: Zoomable viewer.
  - **Text / Markdown / CSV / Code**: Clean monospace viewer with text search.
- **Flexible Academic Organization**: Organize as `Semester → Subject → Unit → Documents`, plus create any number of custom nested folders, rename folders and files, move documents between locations, and store notes directly in Google Drive metadata.
- **Import from Moodle / Document URL**: Paste a direct document link to save a permanent copy into Google Drive before exam-week outages. Detects college login redirects cleanly and guides you to download and upload manually when authentication is required.
- **Search & Student Productivity**: Instant search by file name, semester, subject, unit, or note; filter by file type; sort; pagination for large libraries; favourites; recently opened; recently uploaded; and Google Drive storage quota display.
- **Safe Trash-First Deletion**: Deleting a file or folder asks for explicit confirmation and moves it to Google Drive Trash so items can be restored if needed.
- **Least-Privilege Privacy**: Requests only `https://www.googleapis.com/auth/drive.file`, keeps access tokens strictly in browser memory (never in `localStorage` or `sessionStorage`), and provides a one-click Disconnect option.

---

## Installation & Local Setup

### Prerequisites
- [Node.js](https://nodejs.org/) 20+ installed on your Windows laptop.
- A Google account.

### Quick Start (Windows)
Double-click `start-study-library.bat` in the project folder. It will:
1. Install dependencies automatically if `node_modules` is missing.
2. Print your laptop's local IP address for mobile access.
3. Start Study Library at `http://localhost:3000`.

### Manual Start (Any OS)
```bash
npm install
npm run dev
```
Open `http://localhost:3000` in Chrome, Edge, or Safari.

To run the logic unit tests:
```bash
npx --yes tsx --test src/utils/libraryModel.test.ts
```

To build for production:
```bash
npm run build
NODE_ENV=production npm start
```

---

## Connecting Laptop and Mobile Phone

Both devices must sign in with the **same Google account** so they see the exact same Google Drive `Study Library` folder.

### Option A: Deployed HTTPS URL (Recommended)
1. Open the deployed Study Library HTTPS URL in Chrome/Edge (laptop) and Chrome/Safari (phone).
2. Click **Sign in with Google** on both devices using the same account.

### Option B: Local Windows Laptop + Mobile Hotspot
1. Turn on **Mobile Hotspot** in Windows Settings (Network & internet → Mobile hotspot).
2. Connect your phone to your laptop's hotspot Wi-Fi.
3. Start Study Library with `start-study-library.bat`.
4. Note the IPv4 address shown in the terminal (e.g., `http://192.168.137.1:3000`). You can also view it inside Study Library under **Settings**.
5. Open that address on your phone's browser.

> **Important OAuth Note for Local LAN IPs**: Google OAuth blocks plain `http://<private-ip>` origins by default. For full Google sign-in from your phone over the internet, deploy the app to an HTTPS host (Cloud Run, Firebase Hosting, etc.) and add that HTTPS domain to your Google Cloud OAuth **Authorized JavaScript origins** and Firebase **Authorized domains**.

---

## Google Cloud & OAuth Client ID Setup (Self-Hosting)

If you want to run Study Library against your own Google Cloud project:

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project.
2. Navigate to **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
3. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Workspace accounts).
   - Fill in App Name (`Study Library`) and support email.
   - Add only this scope: `https://www.googleapis.com/auth/drive.file`.
   - Under **Test users**, add your own Google account email while the app is in Testing mode.
4. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Authorized JavaScript origins: add `http://localhost:3000` (plus your HTTPS domain if deployed).
   - Copy the generated **OAuth Client ID**.
5. Enable **Google Sign-In** in [Firebase Console](https://console.firebase.google.com/) linked to the same Google Cloud project:
   - Under **Authentication → Sign-in method**, enable **Google**.
   - Under **Authentication → Settings → Authorized domains**, add your deployed domain (`localhost` is pre-authorized).
6. Update `firebase-applet-config.json` in the project root with your project's `projectId`, `appId`, `apiKey`, `authDomain`, `messagingSenderId`, and `oAuthClientId`.

No client secret is required in the frontend because Study Library uses client-side popup OAuth with in-memory access tokens.

---

## Architecture & Privacy Safeguards

- **Permanent Storage**: Google Drive only (`Study Library` root folder). Metadata (notes, favourite state, recently opened timestamp, folder classification, optional source URL) is saved in Google Drive's `description` and `appProperties` fields.
- **No Local Document Storage**: Neither `localStorage`, `sessionStorage`, IndexedDB, SQLite, nor server disk is used to save permanent document copies.
- **Stateless URL Import Proxy (`/api/moodle-proxy`)**:
  - Verifies the caller's Google OAuth bearer token before fetching.
  - Blocks non-HTTP(S) schemes, `localhost`, private IPv4/IPv6 ranges, and cloud metadata endpoints (with DNS validation and per-redirect re-checks).
  - Streams up to 50 MB directly back to the browser in memory without saving files to server disk.
  - Detects HTML login redirects and returns clear instructions to upload manually when Moodle requires authentication.

---

## Troubleshooting

- **Sign-in pop-up blocked**: Allow pop-ups for the Study Library site in your browser address bar and try again.
- **Session expired (`401`)**: In-memory tokens expire after roughly one hour. Click **Sign in with Google** again; your files remain untouched in Drive.
- **Google Drive storage full**: Free up space in Google Drive (including emptying Trash) and retry the upload.
- **Moodle link says sign-in required**: Most college Moodle URLs require an active login cookie. Download the file while logged into Moodle in your browser, then use **Upload** in Study Library to archive it permanently to Google Drive.
- **DOCX/PPTX preview appears blank**: Some browsers block embedded third-party Google Drive preview cookies. Click **Open in Drive** or **Download** from the preview toolbar.
- **Windows phone cannot reach laptop IP**: Ensure Windows Firewall allows Node.js on Private networks and that your phone is connected to the laptop's hotspot (not cellular data).
