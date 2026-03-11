/**
 * Script to generate Gmail API refresh token
 * 
 * Prerequisites:
 * 1. Go to Google Cloud Console (https://console.cloud.google.com/)
 * 2. Create a project or select existing one
 * 3. Enable Gmail API
 * 4. Create OAuth 2.0 credentials (Web application)
 * 5. Add http://localhost:3000 to authorized redirect URIs
 * 6. Download the credentials JSON file
 */

const { google } = require('googleapis');
const readline = require('readline');
const fs = require('fs');
const path = require('path');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise(resolve => rl.question(query, resolve));
}

async function generateRefreshToken() {
  console.log('\n=== Gmail API Refresh Token Generator ===\n');
  console.log('This script will help you generate a refresh token for Gmail API.\n');
  console.log('Prerequisites:');
  console.log('1. Google Cloud Console project with Gmail API enabled');
  console.log('2. OAuth 2.0 Client ID (Web application) created');
    console.log('3. OAuth consent screen configured\n');

  try {
    // Get client ID and secret
    const clientId = await question('Enter your OAuth Client ID: ');
    const clientSecret = await question('Enter your OAuth Client Secret: ');

    if (!clientId || !clientSecret) {
      console.error('Error: Client ID and Secret are required');
      process.exit(1);
    }

    // Validate format
    if (!clientId.includes('.apps.googleusercontent.com')) {
      console.warn('\n⚠️  Warning: Client ID should end with .apps.googleusercontent.com');
      console.warn('Make sure you copied the correct Client ID from Google Cloud Console\n');
    }

    if (!clientSecret.startsWith('GOCSPX-')) {
      console.warn('\n⚠️  Warning: Client Secret should start with GOCSPX-');
      console.warn('Make sure you copied the correct Client Secret from Google Cloud Console\n');
    }

    // Create OAuth2 client
    // Using http://localhost:3000 to match NextAuth and standard Next.js setup
    const redirectUri = 'http://localhost:3000';
    const oauth2Client = new google.auth.OAuth2(
      clientId,
      clientSecret,
      redirectUri
    );

    // Generate auth URL
    const scopes = [
      'https://www.googleapis.com/auth/gmail.send',
      'https://www.googleapis.com/auth/gmail.compose'
    ];

    const authUrl = oauth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: scopes,
      prompt: 'consent' // Force consent screen to get refresh token
    });

    console.log('\n=== Step 1: Authorize the application ===');
    console.log('Open this URL in your browser:');
    console.log('\n' + authUrl + '\n');
    console.log('After authorizing, you will be redirected to a page.');
    console.log('Copy the ENTIRE URL from your browser address bar (it will look like:');
    console.log('http://localhost:3000/?code=...&scope=...)\n');

    const redirectUrl = await question('Paste the redirect URL here: ');

    // Extract code from redirect URL
    let code;
    try {
      const url = new URL(redirectUrl);
      code = url.searchParams.get('code');
      // If code is still encoded, decode it
      if (code) {
        code = decodeURIComponent(code);
      }
    } catch (e) {
      // If not a valid URL, try to extract code manually
      const match = redirectUrl.match(/[?&]code=([^&]+)/);
      if (match) {
        code = decodeURIComponent(match[1]);
      }
    }
    
    // Clean up the code (remove any whitespace)
    if (code) {
      code = code.trim();
    }

    if (!code) {
      console.error('Error: Authorization code is required');
      console.error('Make sure you copied the code from the authorization page');
      process.exit(1);
    }

    console.log('\n=== Step 2: Exchanging code for tokens ===');
    console.log('Extracted code:', code.substring(0, 20) + '...');

    // Exchange code for tokens
    let tokens;
    try {
      const result = await oauth2Client.getToken(code);
      tokens = result.tokens;
      oauth2Client.setCredentials(tokens);
    } catch (error) {
      console.error('\n❌ Error exchanging code for tokens:');
      console.error('Error message:', error.message);
      if (error.response) {
        console.error('Response data:', JSON.stringify(error.response.data, null, 2));
      }
      console.error('\nTroubleshooting:');
      console.error('1. Verify the redirect URI in Google Cloud Console:');
      console.error('   - Go to APIs & Services → Credentials');
      console.error('   - Click your OAuth 2.0 Client ID');
      console.error('   - Under "Authorized redirect URIs", make sure you have:');
      console.error('     http://localhost:3000');
      console.error('2. Verify your Client ID and Secret:');
      console.error('   - Make sure you copied the Client ID and Secret from the SAME OAuth client');
      console.error('   - Client ID should end with .apps.googleusercontent.com');
      console.error('   - Client Secret should start with GOCSPX-');
      console.error('3. The authorization code can only be used once');
      console.error('   - If you already used this code, you need to generate a new one');
      console.error('   - Run the script again to get a fresh authorization URL');
      console.error('4. Make sure you copied the ENTIRE URL, not just the code');
      process.exit(1);
    }

    console.log('\n✅ Success! Tokens generated:\n');
    console.log('Access Token:', tokens.access_token?.substring(0, 20) + '...');
    console.log('Refresh Token:', tokens.refresh_token);
    console.log('Expiry Date:', tokens.expiry_date ? new Date(tokens.expiry_date).toISOString() : 'N/A');

    if (!tokens.refresh_token) {
      console.warn('\n⚠️  Warning: No refresh token received!');
      console.warn('This usually happens if you already authorized the app before.');
      console.warn('Try revoking access at: https://myaccount.google.com/permissions');
      console.warn('Then run this script again.');
      process.exit(1);
    }

    // Save to .env format
    console.log('\n=== Step 3: Add to your .env file ===\n');
    console.log('Add these lines to your .env file:\n');
    console.log(`GMAIL_API_CLIENT_ID=${clientId}`);
    console.log(`GMAIL_API_CLIENT_SECRET=${clientSecret}`);
    console.log(`GMAIL_REFRESH_TOKEN=${tokens.refresh_token}`);
    console.log('\n(You can also use the same credentials for GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET if you want)\n');

    // Optionally save to a file
    const saveToFile = await question('Save to .env.local file? (y/n): ');
    if (saveToFile.toLowerCase() === 'y') {
      const envPath = path.join(process.cwd(), '.env.local');
      const envContent = `\n# Gmail API Configuration\nGMAIL_API_CLIENT_ID=${clientId}\nGMAIL_API_CLIENT_SECRET=${clientSecret}\nGMAIL_REFRESH_TOKEN=${tokens.refresh_token}\n`;
      
      // Append to .env.local if it exists, otherwise create
      if (fs.existsSync(envPath)) {
        fs.appendFileSync(envPath, envContent);
        console.log('\n✅ Appended to .env.local');
      } else {
        fs.writeFileSync(envPath, envContent);
        console.log('\n✅ Created .env.local');
      }
    }

    console.log('\n✅ Done! Your Gmail API is now configured.\n');

  } catch (error) {
    console.error('\n❌ Error:', error.message);
    if (error.response) {
      console.error('Response:', error.response.data);
    }
    process.exit(1);
  } finally {
    rl.close();
  }
}

generateRefreshToken();

