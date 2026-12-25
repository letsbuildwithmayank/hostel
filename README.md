# Mishra Ji Boys Hostel: registration site
 
A website for registering the people who stay at the hostel. The staff log in with a password, fill in a form, take photos of the person and the ID card, and get a PDF with the hostel rules attached. The same PDF is also emailed to the hostel.
 
It is a static site. There is no server, no database and no build step.
 
## Features
 
- Password login. Only a salted hash of the password is in the code.
- Two forms: **permanent renter** and **visitor**.
- Two buttons for every photo: **Camera** and **Upload**. iPhone (HEIC) photos also work.
- The page of the PDF is shown before the download. On a wide screen it fills up while you write.
- The PDF is made in the browser, and `rules.pdf` is added at the end.
- Email with a **Send again** button if the internet fails.
- English and Hindi text.
- A half-filled form is still there after the page reloads.
- Works on phones, tablets and computers.
 
## Made with
 
| Part | Used for it |
|---|---|
| Pages | HTML, CSS and JavaScript, without a framework |
| PDF | [pdf-lib](https://github.com/Hopding/pdf-lib) |
| iPhone photos | [heic-to](https://github.com/hoppergee/heic-to) |
| Email | Google Apps Script web app |
| Password | PBKDF2-SHA512, 210,000 rounds |
| Email link | Locked with AES-GCM. The right password opens it |
| Letters | IBM Plex Sans |
 
## Files
 
| File | What it does |
|---|---|
| `index.html` | All the pages |
| `style.css` | The look |
| `app.js` | Password, forms, download, email |
| `photo.js` | Camera and upload |
| `paper.js` | Draws the page on the screen and in the PDF |
| `config.js` | Hostel name, phones, address, password hash |
| `rules.pdf` | Hostel rules, added to every PDF |
| `assets/` | Logo and fonts |
| `lib/` | Libraries and their licences |
 
## Run it
 
**On a computer:** download the files and double-click `index.html`.
 
**On GitHub Pages:** open **Settings > Pages**, choose **Deploy from a branch**, then `main` and `/ (root)`, and press **Save**.
 
## Change it
 
| To change | Do this |
|---|---|
| Name, phones, address, "Visit hostel" link | Edit `config.js` |
| Rules | Upload a new `rules.pdf` with the same name |
| Colours | Edit the first lines of `style.css`, under `:root` |
| Password or email link | Make a new `config.js` with the setup page. The owner keeps that page, it is not in this repository |
 
## Privacy
 
- The site saves nothing on a server. The details and photos are only in the PDF and in the hostel's email.
- A half-filled form stays in that browser tab only. It is removed when the PDF is made, on **Clear form** and on **Log out**.
- This repository is public. **Never upload filled forms, photos or ID cards here.**
 
## Licences
 
The licences of the libraries and fonts are in `lib/LICENSES.txt`.
 
