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
# Before upgrading an existing database, run python manage.py backup_workspace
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

### Student accounts and email

**Upgrading an existing workspace?** Stop the previous server and run `python manage.py backup_workspace` before migrating. The account migration retires legacy sign-in tokens and pending codes. Students sign in again with their existing passwords.

In `backend/.env`, fill in `UPSC_MAIL_GMAIL_ADDRESS` with your alternate Gmail address and `UPSC_MAIL_GMAIL_APP_PASSWORD` with its [Google App Password](https://support.google.com/accounts/answer/185833?hl=en). Keep your normal Google password private. Development sends real email to student inboxes. No recipient list is required.

From the activated backend environment, run `python manage.py check_email` to verify the connection without sending. Restart `python manage.py runserver` to start the development worker. For a real inbox check, `python manage.py send_test_email` sends one message to the sender. The old console and `EMAIL_*` settings are ignored.

Use **Sign in → Sign up** or **Forgot password?** to verify your inbox. The profile menu includes **Account Security** for changing a password or signing out everywhere.

See the [email and account operations guide](docs/transactional-email.md) for template previews, deployment with Brevo, diagnostics, retention and the billing integration.

### Study workspace

Use the left sidebar to switch between Home, Syllabus, Practice, My Study and Focus. Collapse it for more room. On smaller screens, use the menu beside the page title to open the same navigation. Use **Current paper** to switch papers within the current page. Guests can explore past papers, subject distributions and syllabus topics. Prelims contains GS I and GS II (CSAT). Mains contains Essay and GS I–IV.

Signed-in Home shows a next action, study activity, a calendar and preparation metrics. The next action prioritises a running or paused timer, overdue revisions, today's plan and due questions. It then considers revision sheets, weak topics and topics with past questions. Select a calendar date to add a task. Use **Customise** under Study tools to pin or reorder shortcuts.

Use **Ctrl+K** (or **Cmd+K**) to search across papers for subjects, questions, notes and tools. Arrow keys navigate the results and Enter opens the selected result. The sidebar’s theme button switches between light and dark. The browser uses the device theme until you choose one and remembers your choice and sidebar width. Pins, activity range and saved Prelims practice positions are separate for each account. Settings, Account Security, Milestones and Sign out are in the profile menu.

On signed-in Prelims GS I Home, select a subject in **Question share by subject** to see its note coverage and the three unfinished microthemes with the most past questions. The year selector filters question share. **View progress** shows the GS I timeline across all subjects. Edit **Final date** to change the target pace.

Syllabus percentages use all Prelims GS questions across all years. Each microtheme tracks Notes prepared and an optional confidence score from 0 to 5. Select the question count to practise with notes alongside.

My Study has four sections.

- **Overview** shows progress, session history and a 90-day activity calendar. Clearing history hides finished sessions and preserves study totals and progress.
- **Planner** shows the week or month. Choosing a topic or microtheme fills the task title. Completing a subject-linked study task schedules reviews after 1, 3, 7, 14 and 30 days.
- **Revision** brings together due questions, low-confidence topics, review sheets and upcoming reviews.
- **Weekly review** compares Monday through today with the same days last week. Time and tasks cover all papers. Answer statistics and confidence ratings use the selected paper. Suggestions fit the remaining daily time set in Study preferences and can be added to today's plan.

The app estimates active time in Practice and while reading syllabus notes. Tracking pauses when the tab is hidden or after two minutes of inactivity. In **Focus**, choose a countdown or stopwatch, optionally link a task or topic, then start. Use **Zen mode** to hide navigation. Esc exits Zen mode. The completion chime is optional. The timer continues across pages, reloads and hidden tabs. Use **Take a break** to pause the same session for a preset duration, a custom interval or an open-ended break. When a break ends, study time stays paused until you resume. Automatic tracking is suspended until you finish the timer, including while it is paused. Activity charts include finished study sessions and exclude breaks. Choose 7, 30 or 90 days and use the arrow keys to inspect individual dates.

Overall accuracy uses the latest answer per scored question. Trend accuracy includes retries. Practice labels unverified keys, and questions without usable keys are excluded from accuracy and revision. Missed questions return the next day, correct answers after seven days and consecutive correct answers after thirty days. Study days follow India time.

Run `python manage.py test` in the activated backend environment. In the frontend directory, run `npm run test:e2e` with Microsoft Edge installed. The browser suite starts a separate in-memory Django server on port 8021 and uses Vite on port 5173.
