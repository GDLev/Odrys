// English is the source language in the UI. Bind only the initial UI,
// so recognized text from the user's photo never goes through translation.
export const PAGE_TITLE = 'Odrys — Straighten and clean up photos';

const polish = new Map(Object.entries({
  [PAGE_TITLE]: 'Odrys — Prostowanie i czyszczenie zdjęć',
  'Skip to content': 'Przejdź do treści',
  'Odrys, home': 'Odrys, strona główna',
  'New photo': 'Nowe zdjęcie',
  'Source Code': 'Kod źródłowy',
  'Source code on GitHub': 'Kod źródłowy na GitHubie',
  'Straighten photos.': 'Wyprostuj zdjęcia.',
  'Clean them up.': 'Oczyść kadr.',
  'Example uses': 'Przykładowe zastosowania',
  'For notes': 'Do notatek',
  'For slides': 'Do slajdów',
  'For whiteboard photos': 'Do zdjęć tablic',
  'Correct perspective, even out lighting and reduce color casts. Copy the cleaned image, export it or select the text it contains.': 'Skoryguj perspektywę, wyrównaj oświetlenie i popraw kolory. Skopiuj lub pobierz gotowy obraz albo zaznacz rozpoznany tekst.',
  'Polish and English text recognition': 'Rozpoznawanie tekstu po polsku i angielsku',
  'PNG exports up to 1,800 px': 'Eksport PNG do 1800 px',
  'Your photos stay on your device': 'Zdjęcia pozostają na Twoim urządzeniu',
  'Drop a photo here or paste with': 'Upuść zdjęcie lub wklej je skrótem',
  'Take photo': 'Zrób zdjęcie',
  'Choose photo': 'Wybierz zdjęcie',
  'Camera': 'Aparat',
  'Fit the area you want to capture inside the frame': 'Umieść w ramce obszar, który chcesz sfotografować',
  'Close camera': 'Zamknij aparat',
  'Choose a photo from your device': 'Wybierz zdjęcie z urządzenia',
  'Adjust the corners': 'Dopasuj narożniki',
  'Drag the handles to the corners of the area you want to keep.': 'Przeciągnij uchwyty do narożników obszaru, który chcesz zachować.',
  'Use the arrow keys to fine-tune the selected corner.': 'Użyj strzałek na klawiaturze, aby precyzyjnie przesunąć wybrany punkt.',
  'Top left corner': 'Lewy górny róg',
  'Top right corner': 'Prawy górny róg',
  'Bottom right corner': 'Prawy dolny róg',
  'Bottom left corner': 'Lewy dolny róg',
  'Output aspect ratio': 'Proporcje obrazu',
  'Detect again': 'Wykryj ponownie',
  'Full image': 'Cały kadr',
  'Back': 'Wróć',
  'Process photo': 'Przetwórz zdjęcie',
  'Processing your photo': 'Przetwarzanie zdjęcia',
  'Straightening the image': 'Prostowanie kadru',
  'Correcting colors and lighting': 'Korekta kolorów i oświetlenia',
  'Loading text recognition': 'Ładowanie modelu OCR',
  '(first use only)': '(tylko za pierwszym razem)',
  'Reading text': 'Rozpoznawanie tekstu',
  'Detecting shapes': 'Wykrywanie kształtów',
  'Checking labels': 'Sprawdzanie etykiet',
  'Rebuilding charts': 'Odtwarzanie wykresów',
  'Your image is ready': 'Gotowy obraz',
  'Selectable image text': 'Tekst z obrazu do zaznaczenia',
  'Image filter': 'Filtr obrazu',
  'Clean': 'Czysty',
  'Photo': 'Zdjęcie',
  'Black & white': 'Czarno-biały',
  'Show text': 'Pokaż tekst',
  'Copy image': 'Kopiuj obraz',
  'Download PNG': 'Pobierz PNG',
  'More options': 'Więcej opcji',
  'Copy text': 'Kopiuj tekst',
  'Download SVG with selectable text': 'Pobierz SVG z zaznaczalnym tekstem',
  'Download vector SVG': 'Pobierz wektorowy SVG',
  'Copy SVG code': 'Kopiuj kod SVG',
  'Copied': 'Skopiowano',
  'Could not copy to the clipboard.': 'Nie udało się skopiować do schowka.',
  'Please choose an image file.': 'Wybierz plik graficzny.',
  'Opening HEIC photo…': 'Otwieranie zdjęcia HEIC…',
  'Could not open this photo. Try a JPG or PNG file.': 'Nie udało się otworzyć zdjęcia. Spróbuj użyć JPG lub PNG.',
  'Camera access denied. Choose a photo instead.': 'Brak dostępu do aparatu. Wybierz zdjęcie z pliku.',
  'Camera unavailable. Choose a photo instead.': 'Aparat jest niedostępny. Wybierz zdjęcie z pliku.',
  'Text recognition unavailable. You can still copy or download the image.': 'Rozpoznawanie tekstu jest niedostępne. Nadal możesz skopiować lub pobrać obraz.',
  'Could not process the photo. Check the corners and try again.': 'Nie udało się przetworzyć zdjęcia. Sprawdź narożniki i spróbuj ponownie.',
  'Image copied.': 'Obraz skopiowany.',
  'Could not copy the image. Try Download PNG.': 'Nie udało się skopiować obrazu. Użyj „Pobierz PNG”.',
  'PNG downloaded': 'Pobrano PNG',
  'SVG downloaded': 'Pobrano SVG',
  'SVG with selectable text downloaded': 'Pobrano SVG z tekstem',
  'Text copied': 'Tekst skopiowany',
  'No text to copy': 'Brak tekstu do skopiowania',
  'SVG code copied': 'Kod SVG skopiowany',
}));

export function translate(text) {
  return document.documentElement.lang === 'pl' ? polish.get(text) ?? text : text;
}

export function initLanguage(container, signal, onChange) {
  const button = container.querySelector('#language');
  const bindings = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode, source = node.data, key = source.trim();
    if (polish.has(key)) bindings.push(() => { node.data = source.replace(key, translate(key)); });
  }
  for (const attr of ['aria-label', 'title']) {
    for (const el of container.querySelectorAll(`[${attr}]`)) {
      const key = el.getAttribute(attr);
      if (polish.has(key)) bindings.push(() => el.setAttribute(attr, translate(key)));
    }
  }
  function updateTitle() {
    const title = translate(PAGE_TITLE);
    if (document.title !== title) document.title = title;
  }
  // Next.js can restore its server title after the saved language is applied.
  const titleObserver = new MutationObserver(updateTitle);
  titleObserver.observe(document.head, { childList: true, characterData: true, subtree: true });
  function apply(lang) {
    document.documentElement.lang = lang;
    updateTitle();
    for (const update of bindings) update();
    button.title = lang === 'pl' ? 'Switch to English' : 'Przełącz na polski';
    button.setAttribute('aria-label', button.title);
  }
  let saved;
  try { saved = localStorage.getItem('odrys.language'); } catch { /* Storage is optional. */ }
  if (saved === 'pl') {
    apply(saved);
    onChange();
  }
  button.addEventListener('click', () => {
    const lang = document.documentElement.lang === 'pl' ? 'en' : 'pl';
    apply(lang);
    onChange();
    try { localStorage.setItem('odrys.language', lang); } catch { /* Session only. */ }
  }, { signal });
  return () => {
    titleObserver.disconnect();
    apply('en');
  };
}
