
## 화면 스크립트 묶음(dist/app.min.js)
- 원본은 `js/` 폴더, 로드 순서는 `js/load-order.txt`.
- JS를 고친 뒤에는 반드시 `node tools/build.js`를 실행해 `dist/app.min.js`를 다시 만들고 함께 커밋한다(esbuild 필요: `npm i -g esbuild` 또는 `ESBUILD_PATH` 지정).
