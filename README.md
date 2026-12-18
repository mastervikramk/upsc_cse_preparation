# UPSC Prep App (1995–2026)

Topic-wise UPSC Prelims PYQ browser with an AI Notes & Discussion Chat.

## Stack
- **Backend:** Django 5 + Django Ninja (Python `.venv`)
- **Database:** SQLite (`backend/db.sqlite3`)
- **Frontend:** React + TypeScript + Vite

## Run Locally

### 1. Backend
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

Backend runs at `http://127.0.0.1:8000` (Admin at `http://127.0.0.1:8000/admin/`).

### 2. Frontend
In a second terminal:
```powershell
cd frontend
npm run dev
```

Open `http://localhost:5173`.

### Email signup and password recovery

For local development set `EMAIL_TO_CONSOLE=1` in `backend/.env` with debug mode enabled. Run Django using `manage.py runserver` and read signup and reset codes in that terminal. This mode does not verify inbox ownership. Disable it before configuring SMTP.

Students use an email address and a password they create for UPSC Prep. Their Google password is never needed. The same inbox receives a six-digit code for signup or **Forgot password?**. Codes expire after ten minutes or five attempts. A new code replaces the previous one for the same purpose. A successful password reset signs the student out on all devices.

#### Enable email delivery

1. Pick a sender account that you control. For Gmail SMTP, enable [2-Step Verification and create a Google App Password](https://support.google.com/accounts/answer/185833?hl=en) for that sender. Keep this credential private.
2. Add these settings to `backend/.env` and restart Django.

   ```dotenv
   EMAIL_HOST_USER=your-sender@gmail.com
   EMAIL_HOST_PASSWORD=your-sender-app-password
   ```

   The backend removes spaces from Gmail App Passwords. The defaults are `smtp.gmail.com`, port `587` and STARTTLS. Port `465` uses implicit TLS. To use a different authenticated SMTP service, set `EMAIL_HOST`, `EMAIL_PORT` and `DEFAULT_FROM_EMAIL` as needed. No OAuth client ID is required.
3. Open **Sign in**, select **Sign up**, enter your name and email address, then enter the code and a new UPSC Prep password. For a forgotten password, use **Forgot password?** and sign in again after setting the new password.

#### Diagnose Gmail delivery

From the backend directory, run `.\.venv\Scripts\python.exe manage.py check_gmail`. This command opens an encrypted connection to Gmail, checks the sender login and disconnects without sending a message. It never displays the sender address or password.

If SMTP rejects the login, verify that the App Password belongs to the configured sender. Generate a new one if the Google account password recently changed. Restart Django after editing the settings. If login succeeds but signup still fails, look for `Verification email failed` in the backend terminal. The diagnostic distinguishes sender, recipient, network and message errors.

#### Local testing without SMTP

For a private development machine only, with Django debug mode on, run the following in the backend directory. [Django's console email backend](https://docs.djangoproject.com/en/5.2/topics/email/#console-backend) prints codes in the Django terminal. No emails are delivered.

```powershell
$env:EMAIL_TO_CONSOLE = "1"
.\.venv\Scripts\python.exe manage.py runserver
```

Remove that session variable with `Remove-Item Env:EMAIL_TO_CONSOLE` and restart Django to resume SMTP delivery. Never enable console delivery in a shared environment. For deployment use HTTPS, a private random `DJANGO_SECRET_KEY`, `DEBUG=false` and a shared Django cache across workers for throttling. Run migrations before starting a new deployment. The browser tests use a separate in-memory database and mailbox.

### Study workspace

Home, Syllabus, Practice and My Study are the four main pages. Guests can browse questions and the syllabus. Signed-in learners can resume Practice from Home on the same browser. The browser saves filters and reading positions separately for each account. The profile menu contains Settings, Milestones and Sign out. Milestone notifications are off by default.

Syllabus percentages use all Prelims GS questions across all years. Each microtheme tracks Notes prepared and an optional confidence score from 0 to 5. Select the question count to practise with notes alongside.

My Study combines a weekly plan, progress and session history. Choosing a topic or microtheme fills the task title. Clearing history hides finished sessions and preserves study totals and progress. Select View calendar to expand the month. Completing a subject-linked study task schedules reviews after 1, 3, 7, 14 and 30 days.

The app estimates active time in Practice and while reading syllabus notes. Tracking pauses when the tab is hidden or after two minutes of inactivity. The optional Focus stopwatch in the header runs across pages and continues while the tab is hidden. Automatic tracking is suspended until you finish the timer, including while it is paused.

Overall accuracy uses the latest answer per scored question. Trend accuracy includes retries. Practice labels unverified keys, and questions without usable keys are excluded from accuracy and revision. Missed questions return the next day, correct answers after seven days and consecutive correct answers after thirty days. Study days follow India time.

Run `python manage.py test` in the activated backend environment. In the frontend directory, run `npm run test:e2e` with Microsoft Edge installed. The browser suite starts a separate in-memory Django server on port 8021 and uses Vite on port 5173.
