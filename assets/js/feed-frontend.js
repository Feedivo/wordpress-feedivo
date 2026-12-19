(function () {
	'use strict';

	if (window.FeedivoFrontend && typeof window.FeedivoFrontend.init === 'function') {
		return;
	}

	function i18n(key, fallback) {
		var front = window.feedivoFront;
		var table = front && typeof front === 'object' && !front.nodeType && front.i18n ? front.i18n : {};
		return typeof table[key] === 'string' && table[key] ? table[key] : fallback;
	}

	function httpUrl(url) {
		return /^https?:\/\//i.test(url || '') ? url : '';
	}

	var gallery = { urls: [], index: 0, alt: '' };
	var lastFocus = null;
	var scrollLock = '';
	var lightbox = null;

	var CAROUSEL_INTERVAL = 4500;
	var CAROUSEL_HOLD = 7000;
	var SNAP_EDGE = 2;

	function platformLabel(platform) {
		if (platform === 'youtube') {
			return 'YouTube';
		}
		return platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : '';
	}

	function cardPayload(card) {
		var el = card.querySelector('script.feedivo-post');
		if (!el && card.closest) {
			var row = card.closest('.post-row');
			el = row ? row.querySelector('script.feedivo-post') : null;
		}
		try {
			return JSON.parse(el ? el.textContent : '{}') || {};
		} catch (e) {
			return {};
		}
	}

	function getLightbox() {
		if (lightbox && lightbox.isConnected) {
			return lightbox;
		}
		var box = document.querySelector('.feedivo-lightbox');
		lightbox = box;
		if (!box) {
			return null;
		}

		box.addEventListener('click', function (event) {
			if (event.target === box || event.target.classList.contains('feedivo-lightbox-close')) {
				closeLightbox();
			}
			if (event.target.classList.contains('feedivo-lightbox-prev')) {
				stepGallery(-1);
			}
			if (event.target.classList.contains('feedivo-lightbox-next')) {
				stepGallery(1);
			}
		});

		return box;
	}

	document.addEventListener('keydown', function (event) {
		if (!lightbox || lightbox.hidden) {
			return;
		}
		if (event.key === 'Escape') {
			closeLightbox();
		}
		if (event.key === 'ArrowLeft') {
			stepGallery(-1);
		}
		if (event.key === 'ArrowRight') {
			stepGallery(1);
		}
	});

	function platformIcon(card) {
		var item = card.closest ? card.closest('.post-row') || card : card;
		var icon = item.querySelector('.post-card__chip svg');
		return icon ? icon.cloneNode(true) : null;
	}

	function stepGallery(direction) {
		var box = getLightbox();
		if (!box || gallery.urls.length < 2) {
			return;
		}
		gallery.index = (gallery.index + direction + gallery.urls.length) % gallery.urls.length;
		renderGallery(box);
	}

	function renderGallery(box) {
		var img = box.querySelector('.feedivo-lightbox-media > img');
		var count = box.querySelector('.feedivo-lightbox-count');
		var url = gallery.urls[gallery.index] || '';
		if (url) {
			img.src = url;
		} else {
			img.removeAttribute('src');
		}

		var alt = gallery.alt || i18n('post', 'Beitrag');
		img.alt = gallery.urls.length > 1
			? alt + ' — ' + i18n('image', 'Bild') + ' ' + (gallery.index + 1)
				+ ' ' + i18n('of', 'von') + ' ' + gallery.urls.length
			: alt;
		count.textContent = (gallery.index + 1) + ' / ' + gallery.urls.length;
	}

	function feedOf(card) {
		var embed = card && card.closest ? card.closest('.feed-embed') : null;

		var layout = card && card.closest ? card.closest('.feed-layout') : null;
		var von = layout || embed;
		var off = embed ? embed.getAttribute('data-feed-hide') : '';
		var stil = von ? getComputedStyle(von) : null;
		return {
			accent: stil ? stil.getPropertyValue('--feed-accent').trim() : '',
			radius: stil ? stil.getPropertyValue('--feed-radius').trim() : '',
			shows: function (part) {
				return !off || (',' + off + ',').indexOf(',' + part + ',') === -1;
			}
		};
	}

	function spiegle(box, name, wert) {
		if (wert) {
			box.style.setProperty(name, wert);
		} else {
			box.style.removeProperty(name);
		}
	}

	function openLightbox(card) {
		var box = getLightbox();
		if (!box) {
			return;
		}
		var badge = box.querySelector('.feedivo-lightbox-badge');
		var author = box.querySelector('.feedivo-lightbox-author');
		var caption = box.querySelector('.feedivo-lightbox-caption');
		var date = box.querySelector('.feedivo-lightbox-date');
		var link = box.querySelector('.feedivo-lightbox-link');
		var play = box.querySelector('.feedivo-lightbox-play');
		var details = box.querySelector('.feedivo-lightbox-details');

		var feed = feedOf(card);
		spiegle(box, '--feed-accent', feed.accent);
		spiegle(box, '--feed-radius', feed.radius);

		var d = cardPayload(card);
		var platform = d.platform || '';
		var permalink = httpUrl(d.permalink);
		var isVideo = d.type === 'video';
		var label = platformLabel(platform);

		gallery.urls = Array.isArray(d.gallery) ? d.gallery.slice() : [];
		gallery.index = 0;
		gallery.alt = d.alt || '';
		if (!gallery.urls.length) {
			gallery.urls = [(isVideo ? (d.thumbnail || d.media) : (d.media || d.thumbnail)) || ''];
		}
		gallery.urls = gallery.urls.filter(function (u) { return typeof u === 'string' && u !== ''; });

		var videoUrl = d.video || '';
		var embedUrl = /^https:\/\//i.test(d.embed || '') ? d.embed : '';
		var textOnly = !embedUrl && !(isVideo && videoUrl) && !gallery.urls.length;
		var mediaBox = box.querySelector('.feedivo-lightbox-media');
		var inner = box.querySelector('.feedivo-lightbox-inner');
		if (textOnly) {
			mediaBox.style.setProperty('display', 'none', 'important');
			inner.style.setProperty('width', 'min(560px, 94vw)', 'important');
			inner.style.setProperty('height', 'auto', 'important');
			inner.style.setProperty('max-height', '100%', 'important');
		} else {
			mediaBox.style.removeProperty('display');
			inner.style.removeProperty('width');
			inner.style.removeProperty('height');
			inner.style.removeProperty('max-height');
		}

		var multiple = gallery.urls.length > 1;
		box.querySelector('.feedivo-lightbox-prev').hidden = !multiple;
		box.querySelector('.feedivo-lightbox-next').hidden = !multiple;
		box.querySelector('.feedivo-lightbox-count').hidden = !multiple;
		renderGallery(box);

		var icon = feed.shows('platform') && /^[a-z]+$/.test(platform) ? platformIcon(card) : null;
		if (icon) {
			badge.className = 'feedivo-lightbox-badge badge-platform-' + platform;
			badge.textContent = '';
			var name = document.createElement('span');
			name.textContent = label;
			badge.appendChild(icon);
			badge.appendChild(name);
			badge.hidden = false;
		} else {
			badge.className = 'feedivo-lightbox-badge';
			badge.hidden = true;
		}

		var authorText = feed.shows('author') && d.author ? '@' + d.author : '';
		var captionText = feed.shows('caption') ? (d.caption || '') : '';
		var dateText = feed.shows('date') ? (d.date || '') : '';
		author.textContent = authorText;
		author.hidden = authorText === '';
		caption.textContent = captionText;
		caption.hidden = captionText === '';
		date.textContent = dateText;
		date.hidden = dateText === '';

		var video = box.querySelector('.feedivo-lightbox-video');
		var embedBox = box.querySelector('.feedivo-lightbox-embed');
		var img = box.querySelector('.feedivo-lightbox-media > img');
		embedBox.hidden = true;
		embedBox.innerHTML = '';
		if (embedUrl) {
			img.hidden = true;
			play.hidden = true;
			video.hidden = true;
			video.removeAttribute('src');
			box.querySelector('.feedivo-lightbox-prev').hidden = true;
			box.querySelector('.feedivo-lightbox-next').hidden = true;
			box.querySelector('.feedivo-lightbox-count').hidden = true;
			var frame = document.createElement('iframe');
			frame.src = embedUrl + (embedUrl.indexOf('?') === -1 ? '?' : '&') + 'autoplay=1&rel=0';
			frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
			frame.setAttribute('allowfullscreen', '');
			frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
			frame.title = label ? label + '-Video' : 'Video';
			embedBox.appendChild(frame);
			embedBox.hidden = false;
		} else if (isVideo && videoUrl) {
			img.hidden = true;
			play.hidden = true;
			box.querySelector('.feedivo-lightbox-prev').hidden = true;
			box.querySelector('.feedivo-lightbox-next').hidden = true;
			box.querySelector('.feedivo-lightbox-count').hidden = true;
			video.src = videoUrl;
			video.poster = d.thumbnail || d.media || '';
			video.hidden = false;

			var playing = video.play();
			if (playing && playing.catch) { playing.catch(function () {}); }
		} else {
			video.hidden = true;
			video.removeAttribute('src');
			img.hidden = textOnly;
			if (isVideo && permalink && !textOnly) {
				play.href = permalink;
				play.hidden = false;
			} else {
				play.hidden = true;
			}
		}

		if (feed.shows('source') && permalink) {
			link.href = permalink;
			link.textContent = label
				? i18n('viewOn', 'Auf %s ansehen').replace('%s', label)
				: i18n('viewOriginal', 'Original ansehen');
			link.hidden = false;
		} else {
			link.hidden = true;
		}

		if (details) {
			details.hidden = badge.hidden && author.hidden && caption.hidden && date.hidden && link.hidden;
		}

		if (box.hidden) {
			lastFocus = document.activeElement;
			scrollLock = document.body.style.overflow;
		}

		if (box.parentNode !== document.body) {
			document.body.appendChild(box);
		}

		document.body.style.setProperty('overflow', 'hidden', 'important');
		document.body.classList.add('feedivo-lightbox-open');
		box.hidden = false;
		var closeBtn = box.querySelector('.feedivo-lightbox-close');
		if (closeBtn) { closeBtn.focus(); }
	}

	function closeLightbox() {
		var box = lightbox;
		if (box) {
			box.hidden = true;
			var v = box.querySelector('.feedivo-lightbox-video');
			if (v) { v.pause(); v.removeAttribute('src'); v.load(); }

			var e = box.querySelector('.feedivo-lightbox-embed');
			if (e) { e.hidden = true; e.innerHTML = ''; }
		}
		document.body.style.overflow = scrollLock;
		document.body.classList.remove('feedivo-lightbox-open');
		if (lastFocus && typeof lastFocus.focus === 'function') { lastFocus.focus(); }
		lastFocus = null;
	}

	function initMasonry(root) {
		var scope = root || document;
		var grids = scope.querySelectorAll('.feed-layout--masonry');
		Array.prototype.forEach.call(grids, function (grid) {

			grid.style.setProperty('grid-auto-rows', '1px', 'important');
			grid.style.setProperty('row-gap', '0', 'important');

			function relayout() {
				var gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
				Array.prototype.forEach.call(grid.querySelectorAll('.post-card'), function (card) {
					var h = card.getBoundingClientRect().height;
					card.style.gridRowEnd = 'span ' + Math.ceil(h + gap);
				});
			}

			var pending = null;
			function schedule() {
				if (pending) { return; }
				pending = requestAnimationFrame(function () { pending = null; relayout(); });
			}

			if (!grid.getAttribute('data-masonry-on')) {
				grid.setAttribute('data-masonry-on', '1');
				if (typeof ResizeObserver === 'function') {
					grid._feedivoMasonryRO = new ResizeObserver(schedule);
					grid._feedivoMasonryRO.observe(grid);
				} else {
					window.addEventListener('resize', schedule);
				}
			}

			var ro = grid._feedivoMasonryRO;
			if (ro) {
				Array.prototype.forEach.call(grid.querySelectorAll('.post-card'), function (card) {
					ro.observe(card);
				});
			}
			Array.prototype.forEach.call(grid.querySelectorAll('img'), function (img) {
				if (img.complete || img.getAttribute('data-masonry-img')) { return; }
				img.setAttribute('data-masonry-img', '1');
				img.addEventListener('load', schedule);
				img.addEventListener('error', schedule);
			});

			relayout();
		});
	}

	function initCarousels(root) {
		var scope = root || document;
		var wraps = scope.querySelectorAll('.feed-carousel');
		Array.prototype.forEach.call(wraps, function (wrap) {
			var track = wrap.querySelector('.feed-layout--carousel');
			var prev = wrap.querySelector('.feed-carousel-prev');
			var next = wrap.querySelector('.feed-carousel-next');
			if (!track || !prev || !next || wrap.getAttribute('data-carousel-on')) {
				return;
			}
			wrap.setAttribute('data-carousel-on', '1');

			var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
			var behavior = reduce ? 'auto' : 'smooth';
			var direction = 1;
			var lastFrom = -1;
			var positions = null, counted = -1, measured = -1;

			function snapPositions() {
				var cards = track.querySelectorAll('.post-card');
				if (positions && cards.length === counted && track.scrollWidth === measured) {
					return positions;
				}
				counted = cards.length;
				measured = track.scrollWidth;
				var base = track.getBoundingClientRect().left;
				var pos = track.scrollLeft;
				var max = Math.max(0, track.scrollWidth - track.clientWidth);
				var list = [];
				Array.prototype.forEach.call(cards, function (card) {
					var left = Math.round(Math.min(max, Math.max(0, pos + card.getBoundingClientRect().left - base)));
					if (!list.length || left - list[list.length - 1] > SNAP_EDGE) {
						list.push(left);
					}
				});
				positions = list;
				return list;
			}

			function snapTarget(dir) {
				var list = snapPositions();
				var pos = track.scrollLeft;
				for (var i = 0; i < list.length; i++) {
					var left = dir > 0 ? list[i] : list[list.length - 1 - i];
					if (dir > 0 ? left > pos + SNAP_EDGE : left < pos - SNAP_EDGE) {
						return left;
					}
				}
				return null;
			}

			function step(dir) {
				var target = snapTarget(dir);
				if (target !== null) {
					track.scrollTo({ left: target, behavior: behavior });
				}
				return target;
			}

			var placed = false;
			function placeArrows() {
				var top = wrap.getBoundingClientRect().top;
				var middle = Infinity;
				Array.prototype.forEach.call(track.querySelectorAll('.post-card'), function (card) {
					var media = card.querySelector('img, .post-card__placeholder');
					var box = media ? media.getBoundingClientRect() : null;
					if (box && box.height > 0) { middle = Math.min(middle, box.top + box.height / 2 - top); }
				});
				if (middle === Infinity) { return; }
				placed = true;
				prev.style.setProperty('top', Math.round(middle) + 'px', 'important');
				next.style.setProperty('top', Math.round(middle) + 'px', 'important');
			}

			function overflowing() { return track.scrollWidth > track.clientWidth + SNAP_EDGE; }

			function updateArrows() {
				var on = overflowing();
				if (!placed) { placeArrows(); }
				prev.hidden = next.hidden = !on;
				prev.disabled = !on || snapTarget(-1) === null;
				next.disabled = !on || snapTarget(1) === null;
			}

			var queued = false;
			function queueArrows() {
				if (queued) { return; }
				queued = true;
				requestAnimationFrame(function () { queued = false; updateArrows(); });
			}
			function remeasure() { positions = null; placed = false; queueArrows(); }

			track.addEventListener('scroll', queueArrows, { passive: true });

			var ro = null, io = null;
			if (typeof ResizeObserver === 'function') {
				ro = new ResizeObserver(remeasure);
				ro.observe(track);
			} else {
				window.addEventListener('resize', remeasure);
			}

			Array.prototype.forEach.call(track.querySelectorAll('img'), function (img) {
				if (!img.complete) { img.addEventListener('load', remeasure); }
			});
			updateArrows();

			var timer = null;
			var hovering = false;
			var holdUntil = 0;
			var onScreen = true;

			function hold() { holdUntil = Date.now() + CAROUSEL_HOLD; }
			function stop() { clearTimeout(timer); timer = null; }

			function blocked() {
				return hovering
					|| !onScreen
					|| document.hidden
					|| Date.now() < holdUntil
					|| document.body.classList.contains('feedivo-lightbox-open')
					|| keyboardFocusInside()
					|| !overflowing();
			}

			function keyboardFocusInside() {
				try {
					return !!wrap.querySelector(':focus-visible');
				} catch (e) {
					return false;
				}
			}

			function advance() {
				var from = track.scrollLeft;
				if (Math.abs(from - lastFrom) <= SNAP_EDGE) { direction = -direction; }
				lastFrom = from;
				if (step(direction) === null) {
					direction = -direction;
					step(direction);
				}
			}

			function run() {
				timer = null;

				if (!document.body.contains(track)) {
					if (ro) { ro.disconnect(); }
					if (io) { io.disconnect(); }
					return;
				}
				if (!blocked()) { advance(); }
				timer = setTimeout(run, CAROUSEL_INTERVAL);
			}

			var autoplay = !reduce && track.getAttribute('data-feed-autoplay') !== 'off';
			function resume() { if (autoplay && timer === null) { timer = setTimeout(run, CAROUSEL_INTERVAL); } }

			prev.addEventListener('click', function () { step(-1); hold(); });
			next.addEventListener('click', function () { step(1); hold(); });

			wrap.addEventListener('pointerenter', function (event) {
				if (event.pointerType === 'mouse') { hovering = true; stop(); }
			});
			wrap.addEventListener('pointerleave', function (event) {
				if (event.pointerType === 'mouse') { hovering = false; resume(); }
			});

			track.addEventListener('pointerdown', hold);
			track.addEventListener('touchstart', hold, { passive: true });
			track.addEventListener('keydown', hold);
			track.addEventListener('wheel', function (event) {
				if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) { hold(); }
			}, { passive: true });

			if (autoplay) {
				if (typeof IntersectionObserver === 'function') {
					io = new IntersectionObserver(function (entries) {
						onScreen = entries[entries.length - 1].isIntersecting;
					});
					io.observe(track);
				}
				timer = setTimeout(run, CAROUSEL_INTERVAL);
			}
		});
	}

	function loadMoreWordPress(button, wrap) {
		var settings = window.feedivoFront || {};
		if (!settings.ajaxUrl) {
			return;
		}

		var page = parseInt(wrap.getAttribute('data-feedivo-page') || '1', 10) + 1;
		var label = button.textContent;

		button.disabled = true;
		button.textContent = i18n('loading', 'Lädt…');

		var body = new FormData();
		body.append('action', 'feedivo_load_more');
		body.append('term', wrap.getAttribute('data-feedivo-term') || '0');
		body.append('page', String(page));

		fetch(settings.ajaxUrl, { method: 'POST', body: body, credentials: 'same-origin' })
			.then(function (response) { return response.json(); })
			.then(function (result) {
				if (!result || !result.success) {
					button.disabled = false;
					button.textContent = label;
					return;
				}

				wrap.querySelector('.feedivo-items').insertAdjacentHTML('beforeend', result.data.html || '');
				wrap.setAttribute('data-feedivo-page', String(page));

				initMasonry(wrap);

				if (result.data.has_more) {
					button.disabled = false;
					button.textContent = label;
				} else {

					var wrapEl = button.closest('.feed-loadmore-wrap') || button;
					wrapEl.parentNode.removeChild(wrapEl);
				}
			})
			.catch(function () {
				button.disabled = false;
				button.textContent = label;
			});
	}

	document.addEventListener('click', function (event) {
		if (!event.target.closest) {
			return;
		}

		var facade = event.target.closest('[data-feedivo-embed]');
		if (facade) {
			event.preventDefault();
			var url = facade.getAttribute('data-feedivo-embed') || '';
			var holder = document.createElement('div');
			holder.className = 'feedivo-single-embed';
			var frame = document.createElement('iframe');
			frame.src = url + (url.indexOf('?') === -1 ? '?' : '&') + 'autoplay=1&rel=0';
			frame.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
			frame.setAttribute('allowfullscreen', '');
			frame.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
			frame.title = facade.getAttribute('data-feedivo-embed-title') || i18n('play', 'Video abspielen');
			holder.appendChild(frame);
			facade.parentNode.replaceChild(holder, facade);
			return;
		}

		var more = event.target.closest('.feed-loadmore');
		if (more) {
			var feed = more.closest('.feedivo-feed[data-feedivo-term]');
			if (feed) {
				event.preventDefault();
				loadMoreWordPress(more, feed);
				return;
			}
		}

		var card = event.target.closest('[data-feedivo-lightbox]');
		if (card) {
			event.preventDefault();
			openLightbox(card);
		}
	});

	function initAll(root) {
		initCarousels(root);
		initMasonry(root);
	}

	if (document.readyState !== 'loading') {
		initAll(document);
	} else {
		document.addEventListener('DOMContentLoaded', function () { initAll(document); });
	}

	window.FeedivoFrontend = {
		initCarousels: initCarousels,
		initMasonry: initMasonry,
		init: initAll
	};
})();
