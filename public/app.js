document.addEventListener('DOMContentLoaded', () => {
  const initialToast = document.querySelector('.toast-message');
  if (initialToast) window.setTimeout(() => initialToast.remove(), 4000);
  const showToast = (message) => {
    const toast = document.createElement('div');
    toast.className = 'toast-message';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.append(toast);
    window.setTimeout(() => toast.remove(), 4000);
  };
  const bindPropertyImageFallback = (image) => {
    image.addEventListener('error', () => {
      if (image.dataset.fallbackApplied === 'true') return;
      image.dataset.fallbackApplied = 'true';
      image.classList.add('property-image-fallback');
      image.alt = `${image.dataset.propertyImageLabel || 'Property'} photo unavailable`;
      image.src = '/images/property-placeholder.svg';
    }, { once: true });
    if (image.complete && !image.naturalWidth && image.dataset.fallbackApplied !== 'true') {
      image.dataset.fallbackApplied = 'true';
      image.classList.add('property-image-fallback');
      image.alt = `${image.dataset.propertyImageLabel || 'Property'} photo unavailable`;
      image.src = '/images/property-placeholder.svg';
    }
  };
  document.querySelectorAll('img[data-property-image]').forEach(bindPropertyImageFallback);

  const bindFavoriteToggle = (button) => {
    button.addEventListener('click', async () => {
      if (button.disabled) return;
      button.disabled = true;
      button.classList.add('is-loading');
      try {
        const response = await fetch('/favourites/toggle', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': document.querySelector('meta[name="csrf-token"]').content,
          },
          body: JSON.stringify({ homeId: button.dataset.homeId }),
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.error || 'Could not update favourites.');
        button.setAttribute('aria-pressed', String(result.saved));
        button.setAttribute('aria-label', result.saved ? 'Remove from favourites' : 'Add to favourites');
        button.classList.toggle('is-favorite', result.saved);
        document.querySelectorAll('[data-favorite-count]').forEach((badge) => {
          badge.textContent = result.favoriteCount;
        });
        if (!result.saved && button.closest('[data-favourites-list]')) {
          const card = button.closest('.property-card');
          const grid = button.closest('[data-favourites-list]');
          if (card) card.remove();
          if (grid && !grid.querySelector('.property-card')) {
            grid.outerHTML = '<div class="empty-state"><div class="empty-icon" aria-hidden="true">♡</div><h2>Your wishlist is ready when you are</h2><p>Save a home you love and it will appear here.</p><a class="button" href="/homes">Explore stays</a></div>';
          }
        }
      } catch (error) {
        showToast(error.message);
      } finally {
        button.disabled = false;
        button.classList.remove('is-loading');
      }
    });
  };
  const menuToggle = document.querySelector('.menu-toggle');
  const drawer = document.querySelector('.mobile-drawer');
  const drawerOverlay = document.querySelector('.drawer-overlay');
  const drawerClose = document.querySelector('.drawer-close');

  if (menuToggle && drawer && drawerOverlay && drawerClose) {
    const focusableSelector = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';
    const getFocusableItems = () => [...drawer.querySelectorAll(focusableSelector)]
      .filter((element) => element.getClientRects().length > 0);

    const setDrawerOpen = (isOpen, restoreFocus = true) => {
      drawer.classList.toggle('is-open', isOpen);
      drawerOverlay.classList.toggle('is-open', isOpen);
      drawer.setAttribute('aria-hidden', String(!isOpen));
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.setAttribute('aria-label', isOpen ? 'Close navigation' : 'Open navigation');
      document.body.classList.toggle('nav-open', isOpen);
      if (isOpen) drawerClose.focus();
      else if (restoreFocus) menuToggle.focus();
    };

    menuToggle.addEventListener('click', () => {
      setDrawerOpen(menuToggle.getAttribute('aria-expanded') !== 'true');
    });
    drawerClose.addEventListener('click', () => setDrawerOpen(false));
    drawerOverlay.addEventListener('click', () => setDrawerOpen(false));
    drawer.addEventListener('click', (event) => {
      if (event.target.closest('a[href], form button')) setDrawerOpen(false, false);
    });

    document.addEventListener('keydown', (event) => {
      if (menuToggle.getAttribute('aria-expanded') !== 'true') return;
      if (event.key === 'Escape') {
        event.preventDefault();
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusableItems = getFocusableItems();
      const firstItem = focusableItems[0];
      const lastItem = focusableItems[focusableItems.length - 1];
      if (!firstItem || !lastItem) return;
      if (!drawer.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? lastItem : firstItem).focus();
        return;
      }
      if (event.shiftKey && document.activeElement === firstItem) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    });

    const desktopBreakpoint = window.matchMedia('(min-width: 1051px)');
    const closeOnDesktop = (event) => {
      if (event.matches && menuToggle.getAttribute('aria-expanded') === 'true') {
        setDrawerOpen(false, false);
      }
    };
    if (desktopBreakpoint.addEventListener) desktopBreakpoint.addEventListener('change', closeOnDesktop);
    else desktopBreakpoint.addListener(closeOnDesktop);
  }

  document.querySelectorAll('.favorite-toggle').forEach(bindFavoriteToggle);

  const renderLocationSuggestions = (input, list, query, homes, onSelect) => {
    if (!input || !list) return;
    const destinations = window.StaySphereDestinations.getSuggestions(query, 6)
      .map((destination) => ({
        label: destination,
        detail: 'Popular destination',
        value: destination,
      }));
    const destinationNames = new Set(destinations.map(({ label }) => label.toLocaleLowerCase()));
    const propertyOptions = homes
      .filter((home) => home.name && !destinationNames.has(home.name.toLocaleLowerCase()))
      .slice(0, 6)
      .map((home) => ({
        label: home.name,
        detail: home.location || '',
        value: home.name,
      }));
    const options = [...destinations, ...propertyOptions].slice(0, 8);

    list.replaceChildren();
    options.forEach((option) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'search-suggestion';
      button.setAttribute('role', 'option');
      button.dataset.value = option.value;
      const label = document.createElement('strong');
      label.textContent = option.label;
      const detail = document.createElement('span');
      detail.textContent = option.detail;
      button.append(label, detail);
      button.addEventListener('click', () => onSelect(option.value));
      list.append(button);
    });
    list.hidden = options.length === 0;
    list.dataset.dismissed = 'false';
    input.setAttribute('aria-expanded', String(options.length > 0));
  };

  const clearLocationSuggestions = (input, list) => {
    if (!list) return;
    list.replaceChildren();
    list.hidden = true;
    list.dataset.dismissed = 'true';
    input?.setAttribute('aria-expanded', 'false');
  };

  const bindSuggestionKeyboard = (input, list) => {
    if (!input || !list) return;
    let activeIndex = -1;
    input.addEventListener('keydown', (event) => {
      if (list.hidden) return;
      const options = [...list.querySelectorAll('.search-suggestion')];
      if (!options.length) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        activeIndex = (activeIndex + 1) % options.length;
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        activeIndex = activeIndex <= 0 ? options.length - 1 : activeIndex - 1;
      } else if (event.key === 'Enter' && activeIndex >= 0) {
        event.preventDefault();
        options[activeIndex].click();
        activeIndex = -1;
        return;
      } else if (event.key === 'Escape') {
        clearLocationSuggestions(input, list);
        activeIndex = -1;
        return;
      } else {
        return;
      }
      options.forEach((option, index) => option.classList.toggle('active', index === activeIndex));
    });
  };

  const searchForm = document.querySelector('#home-search-form');
  if (searchForm) {
    const results = document.querySelector('#home-search-results');
    const state = document.querySelector('#home-search-state');
    const status = document.querySelector('#home-search-status');
    const summary = document.querySelector('#home-search-summary');
    const pagination = document.querySelector('#home-search-pagination');
    const suggestions = document.querySelector('#home-search-suggestions');
    const searchInput = document.querySelector('#home-search-q');
    const originalResults = results.innerHTML;
    let debounceTimer;
    let activeRequest;

    const clearSuggestions = () => {
      clearLocationSuggestions(searchInput, suggestions);
    };

    const showSuggestions = (query, homes = []) => {
      renderLocationSuggestions(searchInput, suggestions, query, homes, (value) => {
        searchInput.value = value;
        clearSuggestions();
        runSearch();
      });
    };

    const showSearchState = (title, message, { loading = false, retry = false } = {}) => {
      const wrapper = document.createElement('div');
      wrapper.className = 'empty-state';
      if (loading) {
        const spinner = document.createElement('span');
        spinner.className = 'search-spinner';
        spinner.setAttribute('aria-hidden', 'true');
        wrapper.append(spinner);
      } else {
        const icon = document.createElement('span');
        icon.className = 'empty-icon';
        icon.setAttribute('aria-hidden', 'true');
        icon.textContent = retry ? "!" : "⌕";
        wrapper.append(icon);
      }
      const heading = document.createElement('h2');
      heading.textContent = title;
      const description = document.createElement('p');
      description.textContent = message;
      wrapper.append(heading, description);
      if (retry) {
        const retryButton = document.createElement('button');
        retryButton.className = 'button';
        retryButton.type = 'button';
        retryButton.textContent = 'Try again';
        retryButton.addEventListener('click', runSearch);
        wrapper.append(retryButton);
      }
      state.replaceChildren(wrapper);
      state.hidden = false;
    };

    const renderPagination = ({ page, pages, total }) => {
      pagination.replaceChildren();
      pagination.hidden = pages <= 1;
      if (pages <= 1) return;

      const addPageButton = (label, targetPage, disabled, current = false) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = label;
        button.disabled = disabled;
        if (current) button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => {
          searchForm.elements.page.value = String(targetPage);
          runSearch();
        });
        pagination.append(button);
      };

      addPageButton('Previous', page - 1, page <= 1);
      const pageStatus = document.createElement('span');
      pageStatus.className = 'pagination-status';
      pageStatus.textContent = `Page ${page} of ${pages} · ${total} stays`;
      pagination.append(pageStatus);
      addPageButton('Next', page + 1, page >= pages);
    };

    const makeCard = (home, favoriteIds) => {
      const card = document.createElement('article');
      card.className = 'property-card';
      const imageWrap = document.createElement('div');
      imageWrap.className = 'property-image-wrap';
      const imageLink = document.createElement('a');
      imageLink.className = 'property-image-link';
      imageLink.href = `/homes/${encodeURIComponent(home.id)}`;
      imageLink.setAttribute('aria-label', `View ${home.name}`);
      const image = document.createElement('img');
      image.className = 'property-image';
      image.alt = home.name;
      image.dataset.propertyImageLabel = home.name || 'Property';
      if (home.imageUrl) image.src = home.imageUrl;
      else {
        image.src = '/images/property-placeholder.svg';
        image.dataset.fallbackApplied = 'true';
        image.classList.add('property-image-fallback');
        image.alt = 'Property photo unavailable';
      }
      image.loading = 'lazy';
      imageLink.append(image);
      bindPropertyImageFallback(image);

      const isFavorite = favoriteIds.includes(home.id);
      const favoriteButton = document.createElement('button');
      favoriteButton.className = `favorite-toggle${isFavorite ? ' is-favorite' : ''}`;
      favoriteButton.type = 'button';
      favoriteButton.dataset.homeId = home.id;
      favoriteButton.setAttribute('aria-pressed', String(isFavorite));
      favoriteButton.setAttribute('aria-label', isFavorite ? 'Remove from favourites' : 'Add to favourites');
      favoriteButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.7a5.5 5.5 0 0 0-7.8 0L12 5.8l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.4 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg>';
      bindFavoriteToggle(favoriteButton);
      const category = document.createElement('span');
      category.className = 'property-category';
      category.textContent = home.category;
      imageWrap.append(imageLink, favoriteButton, category);

      const body = document.createElement('div');
      body.className = 'property-card-body';
      const heading = document.createElement('div');
      heading.className = 'property-card-heading';
      const title = document.createElement('h3');
      const titleLink = document.createElement('a');
      titleLink.href = imageLink.href;
      titleLink.textContent = home.name;
      title.append(titleLink);
      heading.append(title);
      const location = document.createElement('p');
      location.className = 'property-location';
      location.textContent = home.location;
      const price = document.createElement('p');
      price.className = 'property-price';
      const priceValue = document.createElement('strong');
      priceValue.textContent = `₹${Number(home.price).toLocaleString('en-IN')}`;
      const priceUnit = document.createElement('span');
      priceUnit.textContent = ' night';
      price.append(priceValue, priceUnit);
      const detailsText = document.createElement('p');
      detailsText.className = 'property-location';
      const capacityDetails = [
        `${home.guests || 2} guests`,
        home.bedrooms !== null && home.bedrooms !== undefined ? `${home.bedrooms} bedrooms` : null,
        home.bathrooms !== null && home.bathrooms !== undefined ? `${home.bathrooms} bathrooms` : null,
      ].filter(Boolean);
      if (home.rating !== null && home.rating !== undefined && Number.isFinite(Number(home.rating))) {
        capacityDetails.push(`★ ${home.rating}`);
      }
      detailsText.textContent = capacityDetails.join(' · ');
      const details = document.createElement('a');
      details.className = 'button button-secondary search-details-button';
      details.href = imageLink.href;
      details.textContent = 'View Details';
      const reserve = document.createElement('a');
      reserve.className = 'button search-details-button';
      reserve.href = `/homes/${encodeURIComponent(home.id)}/reserve`;
      reserve.textContent = 'Book Now';
      body.append(heading, location, price, detailsText, details, reserve);
      card.append(imageWrap, body);
      return card;
    };

    async function runSearch() {
      const params = new URLSearchParams(new FormData(searchForm));
      const hasFilters = ['category', 'guests', 'minPrice', 'maxPrice', 'checkIn', 'checkOut']
        .some((key) => params.get(key))
        || (params.get('sort') && params.get('sort') !== 'recommended');
      const term = (params.get('q') || '').trim();
      activeRequest?.abort();
      if (!term && !hasFilters) {
        results.innerHTML = originalResults;
        results.hidden = false;
        state.hidden = true;
        pagination.hidden = true;
        pagination.replaceChildren();
        status.textContent = '';
        summary.textContent = 'Find your next memorable stay.';
        results.querySelectorAll('.favorite-toggle').forEach(bindFavoriteToggle);
        return;
      }
      const controller = new AbortController();
      activeRequest = controller;
      results.hidden = true;
      results.setAttribute('aria-busy', 'true');
      status.textContent = 'Searching available stays.';
      summary.textContent = term ? `Homes matching “${term}”` : 'Homes matching your filters';
      showSearchState('Finding stays', 'Searching available homes…', { loading: true });

      try {
        const response = await fetch(`/api/homes/search?${params.toString()}`, {
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Search is temporarily unavailable.');
        if (!Array.isArray(data.homes)) throw new Error('Search returned an invalid response. Please try again.');
        if (!data.pagination || !Number.isInteger(data.pagination.page)
            || !Number.isInteger(data.pagination.pages) || !Number.isInteger(data.pagination.total)) {
          throw new Error('Search returned invalid pagination data. Please try again.');
        }
        if (activeRequest !== controller) return;
        const favoriteIds = Array.isArray(data.favoriteIds) ? data.favoriteIds : [];
        if (suggestions.dataset.dismissed !== 'true') showSuggestions(term, data.homes);
        results.replaceChildren(...data.homes.map((home) => makeCard(home, favoriteIds)));
        renderPagination(data.pagination);
        state.hidden = data.homes.length > 0;
        results.hidden = data.homes.length === 0;
        status.textContent = data.homes.length
          ? `${data.pagination.total} ${data.pagination.total === 1 ? 'home' : 'homes'} found.`
          : 'No stays found.';
        summary.textContent = term
          ? `Homes matching “${term}”`
          : 'Homes matching your filters';
        if (!data.homes.length) {
          showSearchState('No homes found', 'Try another location or adjust your filters.');
        }
      } catch (error) {
        if (error.name === 'AbortError') return;
        if (activeRequest !== controller) return;
        results.hidden = true;
        status.textContent = 'Could not complete the property search.';
        showSearchState('Search unavailable', error.message || 'Please try again in a moment.', { retry: true });
      } finally {
        if (activeRequest === controller) {
          activeRequest = null;
          results.removeAttribute('aria-busy');
        }
      }
    }

    searchForm.addEventListener('input', () => {
      searchForm.elements.page.value = '1';
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(runSearch, 300);
    });
    searchInput?.addEventListener('input', () => {
      showSuggestions(searchInput.value);
    });
    bindSuggestionKeyboard(searchInput, suggestions);
    searchForm.querySelector('[data-clear-location]')?.addEventListener('click', () => {
      searchInput.value = '';
      searchForm.elements.page.value = '1';
      clearSuggestions();
      window.clearTimeout(debounceTimer);
      runSearch();
      searchInput.focus();
    });
    searchForm.addEventListener('change', () => {
      searchForm.elements.page.value = '1';
      window.clearTimeout(debounceTimer);
      debounceTimer = window.setTimeout(runSearch, 300);
    });
    searchForm.addEventListener('reset', () => {
      window.setTimeout(() => {
        clearSuggestions();
        runSearch();
      }, 0);
    });
  }

  const homeListSearchForm = document.querySelector('#home-list-search-form');
  if (homeListSearchForm) {
    const input = homeListSearchForm.querySelector('[name="q"]');
    const list = homeListSearchForm.querySelector('.search-suggestions');
    const showSuggestions = (query) => {
      renderLocationSuggestions(input, list, query, [], (value) => {
        input.value = value;
        clearLocationSuggestions(input, list);
        homeListSearchForm.requestSubmit();
      });
    };
    input?.addEventListener('input', () => showSuggestions(input.value));
    bindSuggestionKeyboard(input, list);
    homeListSearchForm.querySelector('[data-clear-location]')?.addEventListener('click', () => {
      input.value = '';
      clearLocationSuggestions(input, list);
      homeListSearchForm.requestSubmit();
      input.focus();
    });
  }

  const adminPropertyForm = document.querySelector('[data-admin-property-form]');
  if (adminPropertyForm) {
    const destinationList = adminPropertyForm.querySelector('#india-destination-list');
    if (destinationList && window.StaySphereDestinations) {
      destinationList.replaceChildren(...window.StaySphereDestinations.destinations.map((destination) => {
        const option = document.createElement('option');
        option.value = destination;
        return option;
      }));
    }

    const categorySelect = adminPropertyForm.querySelector('[data-property-category]');
    const customCategoryField = adminPropertyForm.querySelector('[data-custom-category-field]');
    const customCategoryInput = customCategoryField?.querySelector('input');
    const updateCustomCategory = () => {
      const needsCustomCategory = categorySelect?.value === 'Other';
      if (customCategoryField) customCategoryField.hidden = !needsCustomCategory;
      if (customCategoryInput) customCategoryInput.required = needsCustomCategory;
    };
    categorySelect?.addEventListener('change', updateCustomCategory);
    updateCustomCategory();

    const imageInput = adminPropertyForm.querySelector('[data-property-image-input]');
    const newImageList = adminPropertyForm.querySelector('[data-new-image-list]');
    const existingImageList = adminPropertyForm.querySelector('[data-existing-image-list]');
    const formStatus = document.createElement('p');
    formStatus.className = 'admin-image-status muted';
    formStatus.setAttribute('role', 'status');
    newImageList?.after(formStatus);
    let selectedImages = imageInput ? [...imageInput.files] : [];

    const createImageItem = (file, index) => {
      const item = document.createElement('li');
      item.className = 'admin-image-order-item';
      const preview = document.createElement('img');
      preview.src = URL.createObjectURL(file);
      preview.alt = `Selected property photo ${index + 1}`;
      const label = document.createElement('span');
      label.className = 'admin-image-file-name';
      label.textContent = file.name;
      const actions = document.createElement('div');
      actions.className = 'admin-image-order-actions';
      const moveUp = document.createElement('button');
      moveUp.type = 'button';
      moveUp.className = 'admin-small-button';
      moveUp.textContent = 'Move up';
      moveUp.disabled = index === 0;
      moveUp.setAttribute('aria-label', `Move ${file.name} earlier`);
      moveUp.addEventListener('click', () => moveSelectedImage(index, -1));
      const moveDown = document.createElement('button');
      moveDown.type = 'button';
      moveDown.className = 'admin-small-button';
      moveDown.textContent = 'Move down';
      moveDown.disabled = index === selectedImages.length - 1;
      moveDown.setAttribute('aria-label', `Move ${file.name} later`);
      moveDown.addEventListener('click', () => moveSelectedImage(index, 1));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'admin-danger-button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${file.name}`);
      remove.addEventListener('click', () => {
        selectedImages.splice(index, 1);
        renderSelectedImages();
      });
      actions.append(moveUp, moveDown, remove);
      item.append(preview, label, actions);
      return item;
    };

    const renderSelectedImages = () => {
      if (!newImageList) return;
      newImageList.querySelectorAll('img').forEach((image) => URL.revokeObjectURL(image.src));
      newImageList.replaceChildren(...selectedImages.map(createImageItem));
      formStatus.textContent = selectedImages.length > 9
        ? 'Select no more than nine new images.'
        : selectedImages.length
          ? `${selectedImages.length} new image${selectedImages.length === 1 ? '' : 's'} selected. The first is used as the new cover if no existing photos remain.`
          : '';
    };

    const moveSelectedImage = (index, direction) => {
      const target = index + direction;
      if (target < 0 || target >= selectedImages.length) return;
      [selectedImages[index], selectedImages[target]] = [selectedImages[target], selectedImages[index]];
      renderSelectedImages();
    };

    imageInput?.addEventListener('change', () => {
      selectedImages = [...imageInput.files];
      renderSelectedImages();
    });

    existingImageList?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-image-remove], [data-image-move]');
      if (!button) return;
      const item = button.closest('[data-existing-image-item]');
      if (!item) return;
      if (button.hasAttribute('data-image-remove')) {
        item.remove();
        return;
      }
      const direction = Number(button.dataset.imageMove);
      const sibling = direction < 0 ? item.previousElementSibling : item.nextElementSibling;
      if (!sibling) return;
      if (direction < 0) existingImageList.insertBefore(item, sibling);
      else existingImageList.insertBefore(sibling, item);
    });

    renderSelectedImages();
    adminPropertyForm.addEventListener('submit', (event) => {
      if (selectedImages.length > 9) {
        event.preventDefault();
        formStatus.textContent = 'Select no more than nine new images.';
        return;
      }
      if (!imageInput || typeof DataTransfer === 'undefined') return;
      const transfer = new DataTransfer();
      selectedImages.forEach((file) => transfer.items.add(file));
      imageInput.files = transfer.files;
    });
  }
});
