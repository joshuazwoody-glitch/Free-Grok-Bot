# Windows portable ZIP setup

The Windows package is a portable folder, not an EXE installer.

## First launch

1. Download and extract the ZIP to a folder you control (for example, Documents\\Free-Grok-Bot). Do not run scripts from inside the ZIP preview.
2. Double-click `installer.bat` once. It checks for Node.js 22.22.3 or newer, offers to install/update Node.js LTS through Windows Package Manager (winget), installs locked npm dependencies, runs typecheck, and builds the app.
3. Double-click `start.bat`. The app opens at http://localhost:8787 without asking you to edit `.env`.
4. Use the local email sign-in option (it creates a local profile only; it does not send an email), open Settings → General, and enter your Grok (xAI) API key. Add Composio and Orgo credentials only if you want connected apps or Bot computers. Save; the keys take effect immediately.

## Every later launch

Double-click `start.bat`. It starts the server in the background and opens your browser. Double-click `stop.bat` to shut down only this app. You do not need to rerun the installer for normal use.

## Credentials and privacy

- Provider keys are entered in the app and saved locally to a private `.env` file in the extracted app folder. The app never returns saved keys to the browser; blank fields leave existing values unchanged.
- The app generates its own session secret under `.runtime\\session-secret`; you do not need to create one.
- Keep the extracted folder private and back it up securely. Never include `.env`, `.runtime`, or the `data` folder in a bug report or share them.
- xAI is required for Grok responses. Composio is optional for connected apps. Orgo API key and workspace ID are optional until you use Bot computers. Provider usage and cloud computers may incur charges; set provider spending limits.
- The server listens on 127.0.0.1 by default. Logs are saved under `.runtime`. Do not expose the local server to your network or public internet.

## Troubleshooting

- If Node.js is missing or too old, run `installer.bat` and follow the prompt to install Node.js 22.22.3 or newer.
- If startup fails, open `.runtime\\server-error.log`; `start.bat` also prints the captured startup error.
- If the browser does not open automatically, navigate to http://localhost:8787 after the server starts.
- If Grok does not respond, open Settings → General and check that the xAI key is configured.
