const limaDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Lima",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export const formatLimaDate = (date = new Date()) =>
  limaDateFormatter.format(date);

export const formatLimaMonthStart = (date = new Date()) =>
  `${formatLimaDate(date).slice(0, 7)}-01`;
