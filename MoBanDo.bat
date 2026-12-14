@echo off
chcp 65001 >nul
cd /d "%~dp0"
set PORT=8000
echo QH Map dang chay tai http://localhost:%PORT%  (dong cua so nay de tat)
start "" http://localhost:%PORT%/
where python >nul 2>nul && (python -m http.server %PORT% & goto :eof)
where py >nul 2>nul && (py -m http.server %PORT% & goto :eof)
if exist "%USERPROFILE%\anaconda3\python.exe" ("%USERPROFILE%\anaconda3\python.exe" -m http.server %PORT% & goto :eof)
if exist "C:\ProgramData\anaconda3\python.exe" ("C:\ProgramData\anaconda3\python.exe" -m http.server %PORT% & goto :eof)
echo Khong tim thay Python. Hay cai Python hoac Anaconda roi chay lai.
pause
