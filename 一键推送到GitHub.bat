@echo off
chcp 936 >nul
echo ========================================================
echo   术 (shu) · 中央控制总台 一键推送到 GitHub
echo ========================================================
echo.
git add .
git commit -m "feat: complete shu central admin console with ziwei + qm unified view, KV sync, and auth"
git push -u origin main
echo.
echo ========================================================
echo   推送完成！Cloudflare Pages 将自动构建上线！
echo ========================================================
pause
