// Turns the page into its self-hosted form: local three.js and font, plus the room client.
import { readFile, writeFile } from 'node:fs/promises';
const file = process.argv[2]; let s = await readFile(file, 'utf8');
const swap = (from, to) => { if (s.split(from).length !== 2) throw Error('expected exactly once in index.html: ' + from); s = s.replace(from, () => to); };
swap('https://cdn.jsdelivr.net/npm/three@0.170.0/build/', '/vendor/three/build/');
swap('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/', '/vendor/three/examples/jsm/');
swap('<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>\n', '');
swap('https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;500;700;800&display=swap', '/vendor/font/font.css');
swap('<script type="module">', '<script src="/room-client.js"></script>\n<script type="module">');
await writeFile(file, s);
