exports.error = (req, res, next) => {
  res.status(404).render('404', {
    pageTitle: 'Page Not Found',
    currentPage: 'none'
  });
};

exports.handleError = (error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error('Request failed:', error.name, error.code || '');
  res.status(500).render('500', {
    pageTitle: 'Something went wrong',
    currentPage: 'none',
  });
};
