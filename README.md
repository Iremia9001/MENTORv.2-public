# MENTOR v.2

Welcome to the MENTOR v.2 repository. This project is built using Next.js.

## 1. Install Dependencies

Open a terminal inside your project folder:

```bash
npm install
```

> **Note:** If you encounter dependency conflict errors, use:
> ```bash
> npm install --legacy-peer-deps
> ```

## 2. Configure Environment Variables

The project requires environment variables to connect to Firebase, the database, and other services.

1. Copy the example environment file:
   ```bash
   cp .env.example .env
   ```
2. Edit the `.env` file and fill in the required credentials. *(If you do not have the credentials, contact the developers or project administrators).*

## 3. Run the Project

This will start both the frontend and frontend-integrated backend API routes.

```bash
npm run dev
```

The app should now be running locally at **http://localhost:3000**.

---

## Contributing Guidelines

***🚨 FOR USERS WHO WANT TO COMMIT: DO NOT COMMIT DIRECTLY TO `main`! INSTEAD, CREATE ANOTHER BRANCH AND EDIT THE CODE THERE.***

**⚠️ IF YOU INSTALLED A NEW PACKAGE AND GITHUB DESKTOP DIDN'T PICK IT UP, CONTACT THE CREATOR OF THE REPOSITORY.**

**📝 NOTE: CHANGES WILL BE DISPLAYED AUTOMATICALLY WHEN YOU ARE EDITING CODE WHILE GITHUB DESKTOP IS OPEN.**

### Happy Coding and Have Fun!
