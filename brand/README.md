# Peerview brand

| File | Use |
| --- | --- |
| `mark.svg` | Symbol (play made of nodes) on dark backgrounds |
| `icon.svg` | App icon, source for every executable icon |
| `wordmark.svg` | Symbol + name |

## Colors

| Name | Value | Use |
| --- | --- | --- |
| Peer Yellow | `#FFC53D` | Accent, buttons, logo on dark backgrounds |
| Amber | `#B7791F` | Logo and accents on light backgrounds |
| Night | `#0E1013` | App background |
| Mist | `#E6E8EB` | Text |
| Signal | `#3FB37F` | Connection OK, audio levels |
| Live | `#FF5A5F` | Live status |

## Fonts

Space Grotesk for the name and headings, Inter for the interface, JetBrains Mono for numbers and links.

## Regenerating icons

```bash
cd app && npm run icons
```
Creates `app/build/icon.png`, `icon.icns`, `icon.ico`, the Linux icon set and the web page favicon.
