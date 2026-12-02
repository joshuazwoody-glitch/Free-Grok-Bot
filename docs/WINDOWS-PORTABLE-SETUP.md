# Windows portable ZIP setup

The first Windows test release is a portable folder, not an installer.

## First launch

1. Download the Windows ZIP release and extract the entire folder somewhere you control (for example, Documents\Free-Grok-Bot). Do not run scripts from inside the ZIP preview.
2. Double-click installer.bat once. It checks for Node.js 22.22.3 or newer, offers to install/update Node.js LTS through Windows Package Manager (winget), installs locked npm dependencies, runs typecheck and build, creates .env if it does not exist, and opens .env in Notepad.
3. In .env, enter your own XAI_API_KEY, COMPOSIO_API_KEY, ORGO_API_KEY, and ORGO_WORKSPACE_ID. Keep .env private. The setup script generates SESSION_SECRET locally and does not replace an existing .env.
4. Save and close Notepad. Double-click start.bat. The server runs in the background and your browser opens http://localhost:8787; you can close the launcher window.

## Every later launch

Double-click start.bat. It starts the server in the background and opens your browser. Double-click stop.bat to shut down only this app. You can run start.bat again whenever you want to use it; you do not need to rerun installer.bat. To create a desktop shortcut, right-click start.bat and choose Show more options → Send to → Desktop (create shortcut); wording varies by Windows version.

Run installer.bat again after extracting a newer release or if dependencies/build output need repair. Use stop.bat before replacing files while the app is running. It uses npm ci to restore locked dependencies but does not overwrite .env, the database, or app data.

## Important

- Keep the extracted folder in the same location between launches. The local database and .env live alongside the app in that folder.
- Back up the whole data folder and .env securely before replacing/updating the app folder. Never include .env in a bug report or share it.
- You supply and pay for your xAI, Composio, and Orgo accounts. Provider usage and cloud computers may incur charges. Set provider spending limits.
- The server listens on 127.0.0.1 by default. The background server logs are saved under .runtime; stop.bat checks the saved process identity before stopping it. Do not expose it to your network or the public internet by changing HOST unless you understand and configure the required security controls.
- Initial setup needs internet access to install Node.js (if required) and npm packages. The app also needs configured providers for AI, connected apps, and cloud computers.

## Troubleshooting

- If winget is unavailable, install Node.js 22.22.3 or newer from https://nodejs.org/en/download, open a new terminal, and rerun installer.bat.
- If npm installation fails, check your internet connection and rerun installer.bat.
- If the app reports missing credentials, edit .env, save it, and run start.bat again.
- If the browser does not open automatically, navigate to http://localhost:8787 after the server starts.
