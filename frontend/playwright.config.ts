import { defineConfig } from "@playwright/test";
export default defineConfig({
  webServer: [
    {
      command:
        process.platform === "win32"
          ? "..\\backend\\.venv\\Scripts\\python.exe ..\\backend\\study_test_server.py"
          : "../backend/.venv/bin/python ../backend/study_test_server.py",
      url: "http://127.0.0.1:8021/api/syllabus/full-tree",
    },
    {
      command: "npm run dev",
      url: "http://localhost:5173",
      reuseExistingServer: true,
    },
  ],
});
