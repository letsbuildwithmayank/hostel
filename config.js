/* Settings of this site.
   The password is kept here only as a hash code. To change the password or the email link,
   open owner-tools/setup.html on your computer: it makes a new config.js. */
window.HOSTEL = {
  name: 'Mishra Ji Hostels',
  phones: ['9415970296', '9453367832'],
  address: 'Mardapur, Sadat, Ghazipur 275204',

  // The gender in the form decides the hostel: its name is written on the PDF and its rules are added at the end.
  // site: write the link of that hostel's own website here when it is ready. Until then the first page says "Coming soon".
  girls: { name: 'Mishra Ji Girls Hostel', rules: 'rules-girls.pdf', site: 'girls/index.html' },
  boys: { name: 'Mishra Ji Boys Hostel', rules: 'rules-boys.pdf', site: 'boys/index.html' },

  // These two are made by setup.html
  passwordHash: 'pbkdf2-sha512$210000$ilJZpSi3+VNS/2ixPBKA9w==$rLnjFH5C4FEBmnggg6XTaFTeYSirkvxWaGFne5WJX9U=',
  mailLink: 'iyj9LAiQks15o/c7.km1hzCBUdrqIwEL7Hdiq0s8be12F2zaiZUHlWgyZ8+DgLdcEdy6tmCrHdNWPRb6QkiNj8kb73bEM0nqHKmRueSvAf5/n5TrV67pCYh0XhjAKdIaxmaQEBpbYlauVLzdEQKznn2axc6K6pGzrXEQavonHnbtm0/dErkvhKdlPQLS2UA=='
};
