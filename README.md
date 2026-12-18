<div align="center">

<img src="public/assets/icon.svg" alt="Odrys logo" width="96" height="96">

# Odrys

**Straighten and clean up photos in your browser.**

[![Website: odrys.gdlev.dev](https://img.shields.io/badge/Website-odrys.gdlev.dev-d0106f?style=flat-square)](https://odrys.gdlev.dev)
[![Next.js 16.5.3](https://img.shields.io/badge/Next.js-16.5.3-000000?style=flat-square&logo=nextdotjs)](package.json)
[![TypeScript 7.1.2](https://img.shields.io/badge/TypeScript-7.1.2-3178c6?style=flat-square&logo=typescript&logoColor=white)](package.json)
[![Tailwind CSS 4.3.5](https://img.shields.io/badge/Tailwind_CSS-4.3.5-06b6d4?style=flat-square&logo=tailwindcss&logoColor=white)](package.json)

</div>

![Odrys home screen with the camera and file picker](public/assets/preview.png)

Odrys corrects perspective, evens out lighting and reduces color casts. Use it to clean up photos for your notes or to straighten images of slides and whiteboards. Odrys recognizes Polish and English text so you can select and copy it from the cleaned image.

## Use Odrys

1. Take a photo or choose one from your device. On desktop, you can also drop it onto the page or paste it from the clipboard.
2. Drag the corner handles to adjust the crop. Use the arrow keys for fine adjustments. Keep the automatic aspect ratio or choose 16:9 or 4:3.
3. Process the photo, then choose the Clean, Photo or Black & White filter. Turn on **Show text** to highlight the selectable areas.

The flag in the header switches the interface between English and Polish. Text recognition always uses both languages.

## Export

- **PNG** copies the filtered image to the clipboard or downloads it at up to 1,800 pixels on its longest side.
- **SVG with selectable text** embeds the filtered image with a selectable text layer.
- **Vector SVG** recreates detected shapes, charts and labels. Compare reconstructed details with the source image before reusing them.
- **Copy text** sends all recognized text to the clipboard from the three-dot menu.

## Run locally

With Node.js 20.9 or later, run these commands from the repository root.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000/). To verify the production build locally, run `npm run build` followed by `npm start`.

## Privacy and network access

Photos are processed in the browser. The page loads fonts from Google Fonts and downloads Tesseract.js, its OCR engine and language models when needed. These downloads require an internet connection on first use. The app loads its bundled [heic-to](https://github.com/hoppergee/heic-to) decoder when the browser cannot decode an HEIC photo directly.

Camera and clipboard access depend on browser permissions. Use localhost or HTTPS. If copying is blocked, download the PNG instead.

## Where things are

- `app/odrys.tsx` defines the screens and controls. `app/globals.css` contains the Tailwind entry point and the custom styles for animations, canvas overlays and other browser controls.
- `js/app.js` handles photo input, crop adjustments, processing and export.
- `js/vision.js` detects edges, corrects perspective, restores contrast and identifies shapes and charts.
- `js/ocr.js` runs Tesseract.js and rechecks individual labels.
- `js/svg.js` builds the vector output.
- `js/language.js` provides the Polish translations and saves the language preference.
