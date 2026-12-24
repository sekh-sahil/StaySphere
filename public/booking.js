document.addEventListener('DOMContentLoaded', () => {
  const form = document.querySelector('.booking-form');
  if (!form) return;

  const checkIn = form.querySelector('[name="checkIn"]');
  const checkOut = form.querySelector('[name="checkOut"]');
  const nightlyPrice = Number(form.dataset.nightlyPrice);
  const nightsOutput = form.querySelector('[data-night-count]');
  const totalOutput = form.querySelector('[data-total-price]');
  const totalDisplay = form.querySelector('[data-total-display]');
  const currency = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });

  const updateSummary = () => {
    if (checkIn.value) {
      const nextDay = new Date(`${checkIn.value}T00:00:00Z`);
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      checkOut.min = nextDay.toISOString().slice(0, 10);
      if (checkOut.value && checkOut.value <= checkIn.value) checkOut.value = '';
    }
    const nights = checkIn.value && checkOut.value
      ? Math.max(0, (Date.parse(checkOut.value) - Date.parse(checkIn.value)) / 86400000)
      : 0;
    const total = nights * nightlyPrice;
    nightsOutput.textContent = String(nights);
    totalOutput.textContent = `₹${currency.format(total)}`;
    totalDisplay.textContent = `₹${currency.format(total)}`;
  };

  checkIn.addEventListener('change', updateSummary);
  checkOut.addEventListener('change', updateSummary);
  form.addEventListener('submit', (event) => {
    updateSummary();
    if (!checkIn.value || !checkOut.value || checkOut.value <= checkIn.value) {
      event.preventDefault();
      checkOut.setCustomValidity('Choose a checkout date after check-in.');
      checkOut.reportValidity();
      checkOut.addEventListener('change', () => checkOut.setCustomValidity(''), { once: true });
    } else {
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      submit.textContent = 'Confirming reservation…';
    }
  });
});
