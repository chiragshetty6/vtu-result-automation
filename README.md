# VTU Result Automation

Collects results for a class from [results.vtu.ac.in](https://results.vtu.ac.in) and builds the marks register in Excel, with grades, SGPA and pass statistics.

Made by [Chirag Shetty](https://github.com/chiragshetty6).

## Run it

Needs Node.js 20 or newer.

```bash
git clone https://github.com/chiragshetty6/vtu-result-automation.git
cd vtu-result-automation
npm install
npm start
```

Open http://localhost:4000.

To build a Windows program that runs without Node.js: `npm run build`, then run `dist/vtu-result.exe`.

## Using it

1. **Exam**: enter the exam path (the folder in `results.vtu.ac.in/<exam path>/index.php`) and the headings for the register.
2. **Students**: paste USNs, or choose a CSV or text file.
3. **Results**: type each CAPTCHA. It sends itself after six characters, and the next image is loaded in advance. `Esc` gets a new image.
4. **Subjects**: codes, names and maximum marks are read from the results. Add credits, which VTU does not print. Electives can be combined into one column. A register downloaded earlier can fill this table for you.
5. **Download**: get the Excel file.

Credits are remembered in `credits.json`. Fetched results are kept in `cache/` (22 hours by default), so a second run only asks for the students still missing.

## Grading

| Total out of 100 | 90+ | 80+ | 70+ | 60+ | 55+ | 50+ | 40+ | below 40 |
|---|---|---|---|---|---|---|---|---|
| Grade | O | A+ | A | B+ | B | C | P | F |
| Grade point | 10 | 9 | 8 | 7 | 6 | 5 | 4 | 0 |

A subject is failed (`F`) if the total is below 40% or SEE is below 35% of its maximum, and not eligible (`NE`) if CIE is below 35% of its maximum. Check these against your scheme. They are in `lib/excel.js`.

SGPA counts only the subjects a student took. Result: FCD from 70%, FC from 60%, SC from 40%.

## Settings

`system.config.json` holds the port, folder names, how long results are cached and when old files are deleted.

## Data and responsible use

The register holds students' names and marks. The app only answers on this computer, and files stay here. Use it for students whose results you are allowed to collect, and share the register accordingly.

## Development

`npm test` runs the whole flow against a stand-in portal with made-up students (`test/mock-vtu.js`).

## License

MIT. See [LICENSE](LICENSE).
