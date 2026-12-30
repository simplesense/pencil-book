# Pencil Book

A simple drawing app for Windows, made for a kid used to iPad and Mac apps. No accounts, no ads, works offline.

- **Sketch:** pencil, ink, brush, marker and eraser on plain paper
- **Doodle:** bright markers, shapes, arrows and labels
- **Notes:** lined paper, a pen and a highlighter

Pages save by themselves. Pen pressure works through Windows Ink, so turn that on in your tablet's driver settings. **Test pen** in the app shows whether pressure is working.

## Status

Tested on Linux with a simulated pen. **Not yet tested on a real Windows PC or drawing tablet.** The installer isn't signed, so Windows may show a warning.

## Run and build

```sh
npm install
npm start
npm run dist   # makes dist/Pencil-Book-Setup.exe on Linux; needs makensis (apt install nsis)
```

`web/index.html` is the earlier browser version for iPad and Apple Pencil. Known problem: labels on a reopened page can show in a plain font until the next change.

## License

MIT. The fonts in `src/fonts` have their own licenses, in `src/fonts/LICENSES.txt`.

Built with Claude.
