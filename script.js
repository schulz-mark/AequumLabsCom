document.addEventListener("DOMContentLoaded", () => {
  const header = document.querySelector(".site-header");
  const navLinks = document.querySelectorAll(".nav-link");
  const sections = Array.from(document.querySelectorAll("section[id]"));

  const updateHeaderState = () => {
    const offset = window.scrollY || window.pageYOffset;
    if (!header) return;
    if (offset > 4) {
      header.classList.add("scrolled");
    } else {
      header.classList.remove("scrolled");
    }
  };

  const updateActiveNavLink = () => {
    const scrollPosition = window.scrollY || window.pageYOffset;
    const headerHeight = header ? header.offsetHeight : 0;
    const offset = scrollPosition + headerHeight + 24;

    let activeId = null;

    for (const section of sections) {
      const rect = section.getBoundingClientRect();
      const sectionTop = rect.top + window.scrollY;
      const sectionBottom = sectionTop + section.offsetHeight;
      if (offset >= sectionTop && offset < sectionBottom) {
        activeId = section.id;
        break;
      }
    }

    navLinks.forEach((link) => {
      const href = link.getAttribute("href") || "";
      if (!href.startsWith("#")) return;
      const id = href.slice(1);
      if (id === activeId) {
        link.classList.add("is-active");
      } else {
        link.classList.remove("is-active");
      }
    });
  };

  const handleScroll = () => {
    updateHeaderState();
    updateActiveNavLink();
  };

  window.addEventListener("scroll", handleScroll, { passive: true });
  handleScroll();

  // Theme toggle: dark by default; the choice is remembered in localStorage.
  const root = document.documentElement;
  const toggle = document.querySelector(".theme-toggle");
  const themeColor = document.querySelector('meta[name="theme-color"]');

  const applyTheme = (theme) => {
    root.setAttribute("data-theme", theme);
    const label = theme === "dark" ? "Switch to light mode" : "Switch to dark mode";
    if (toggle) {
      toggle.setAttribute("aria-label", label);
      toggle.setAttribute("title", label);
    }
    if (themeColor) {
      themeColor.setAttribute("content", theme === "dark" ? "#101D32" : "#F5F3EE");
    }
  };

  applyTheme(root.getAttribute("data-theme") === "light" ? "light" : "dark");

  if (toggle) {
    toggle.addEventListener("click", () => {
      const next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      applyTheme(next);
      if (typeof window.gtag === "function") window.gtag("event", "theme_toggle", { theme: next });
      try {
        localStorage.setItem("ae-theme", next);
      } catch (e) {}
    });
  }

  // Analytics: GA4 events sent through the Google tag in <head>. Parameter names
  // match the custom dimensions in GA (percent_scrolled, section, cta_text,
  // cta_location). Nothing personal is collected.
  const track = (name, params) => {
    if (typeof window.gtag === "function") window.gtag("event", name, params);
  };

  // Clicks on tagged links: data-track says which event, data-track-location where.
  const clickEvents = { cta: "cta_click", linkedin: "linkedin_contact", email: "email_contact", resume: "resume_click", nav: "nav_click" };
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-track]");
    if (!link || !clickEvents[link.dataset.track]) return;
    const params = {
      cta_text: link.firstChild ? link.firstChild.textContent.trim() : "",
      cta_location: link.dataset.trackLocation || "",
    };
    const href = link.getAttribute("href") || "";
    if (href.startsWith("#")) params.section = href.slice(1);
    track(clickEvents[link.dataset.track], params);
  });

  // Scroll depth at 25, 50, 75, and 100 percent. Google's automatic scroll
  // tracking already sends 90, under the same event name and parameter.
  const depthMarks = [25, 50, 75, 100];
  const sentDepths = new Set();
  const checkScrollDepth = () => {
    const scrollable = document.documentElement.scrollHeight - window.innerHeight;
    const percent = scrollable <= 0 ? 100 : ((window.scrollY || window.pageYOffset) / scrollable) * 100;
    depthMarks.forEach((mark) => {
      if (percent >= mark - 0.5 && !sentDepths.has(mark)) {
        sentDepths.add(mark);
        track("scroll", { percent_scrolled: mark });
      }
    });
    if (sentDepths.size === depthMarks.length) {
      window.removeEventListener("scroll", checkScrollDepth);
    }
  };
  window.addEventListener("scroll", checkScrollDepth, { passive: true });

  // Section views: sent once per section when it crosses the middle of the screen,
  // which works for short and tall sections alike.
  if ("IntersectionObserver" in window) {
    const sectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          track("section_view", { section: entry.target.dataset.trackSection });
          sectionObserver.unobserve(entry.target);
        });
      },
      { rootMargin: "-45% 0px -45% 0px" }
    );
    document.querySelectorAll("[data-track-section]").forEach((s) => sectionObserver.observe(s));
  }

  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Hero player: the logo animation, then a video, then the logo, then the
  // next video, and round again. A pause button stops the sequence. With
  // reduced motion it rests on the still logo until the visitor presses play.
  const player = document.querySelector("[data-hero-player]");
  if (player) {
    const logo = player.querySelector(".logo-scene");
    const video = player.querySelector("video");
    const button = player.querySelector(".video-toggle");
    const textEl = player.querySelector("figcaption");
    const defaultText = textEl ? textEl.textContent.trim() : "";
    let bank = [];
    try {
      bank = JSON.parse(player.querySelector(".hero-video-bank").textContent);
    } catch (e) {}

    const LOGO_MS = 4200;
    let nextClip = 0;
    let onLogo = true;
    let paused = false;
    let logoTimer = null;
    const shown = new Set();

    const setButton = () => {
      button.classList.toggle("is-paused", paused);
      button.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    };

    const showLogo = () => {
      onLogo = true;
      video.classList.remove("is-active");
      logo.classList.add("is-active");
      // Restart the logo animation by removing and re-adding its class.
      logo.classList.remove("is-playing");
      void logo.offsetWidth;
      logo.classList.add("is-playing");
      if (textEl) textEl.textContent = defaultText;
      // Load the next clip while the logo plays.
      const clip = bank[nextClip];
      if (video.getAttribute("src") !== clip.src) {
        video.src = clip.src;
        video.load();
      }
      clearTimeout(logoTimer);
      if (!paused) logoTimer = setTimeout(showVideo, LOGO_MS);
    };

    const showVideo = () => {
      const clip = bank[nextClip];
      onLogo = false;
      logo.classList.remove("is-active");
      video.classList.add("is-active");
      if (textEl && clip.text) textEl.textContent = clip.text;
      if (!shown.has(clip.id)) {
        shown.add(clip.id);
        track("hero_video_shown", { video: clip.id });
      }
      video.currentTime = 0;
      video.play().catch(() => {
        // Autoplay refused (for example in low-power mode): rest on the logo.
        paused = true;
        setButton();
        showLogo();
      });
    };

    if (logo && video && button && bank.length) {
      video.addEventListener("ended", () => {
        nextClip = (nextClip + 1) % bank.length;
        showLogo();
      });

      button.hidden = false;
      button.addEventListener("click", () => {
        paused = !paused;
        setButton();
        if (paused) {
          clearTimeout(logoTimer);
          if (!onLogo) video.pause();
        } else if (onLogo) {
          // From the still logo (or after reduced motion), go straight to a video.
          showVideo();
        } else {
          video.play().catch(() => {});
        }
      });

      video.preload = "auto";
      if (reduceMotion) {
        paused = true;
        setButton();
        logo.classList.add("is-active");
        video.src = bank[0].src;
      } else {
        setButton();
        showLogo();
      }
    }
  }

  // Copy email: a fallback for visitors with no mail app set up, where a
  // mailto link does nothing useful.
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    const label = btn.textContent;
    btn.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(btn.dataset.copy);
        btn.textContent = "Copied to clipboard";
      } catch (e) {
        btn.textContent = btn.dataset.copy;
      }
      track("email_copy", { location: btn.dataset.trackLocation || "" });
      setTimeout(() => { btn.textContent = label; }, 2500);
    });
  });

  // Page guide: a robot host asks what the visitor is here for, then moves the
  // most useful sections to the top. Every section stays on the page; only the
  // order changes. The choice lasts for this browser session.
  const host = document.querySelector("[data-host]");
  if (host) {
    const main = document.querySelector("main");
    const panel = host.querySelector(".host-panel");
    const badge = host.querySelector(".host-badge");
    const say = host.querySelector(".host-say");
    const bot = host.querySelector(".host-bot");
    const reset = host.querySelector(".host-reset");
    const choices = host.querySelectorAll("[data-host-choice]");
    const greeting = say.textContent;
    const orders = {
      all: ["services", "callbook", "about", "why-aequum", "contact"],
      company: ["why-aequum", "services", "callbook", "about", "contact"],
      mark: ["about", "why-aequum", "services", "callbook", "contact"],
      demo: ["callbook", "contact", "services", "why-aequum", "about"],
    };
    const replies = {
      all: "Done. The page is back in its usual order.",
      company: "Here you go: why Aequum Labs exists comes first, then the services.",
      mark: "Here you go: Mark's background comes first, then what he offers.",
      demo: "Here you go: Callbook comes first, then how to ask Mark for a demo.",
    };
    const contactEmail = document.querySelector('#contact a[href^="mailto:"]');
    const contactHref = contactEmail ? contactEmail.getAttribute("href") : "";
    let closeTimer = null;

    badge.appendChild(bot.querySelector(".bot").cloneNode(true));

    const setOpen = (open) => {
      host.classList.toggle("is-open", open);
      badge.setAttribute("aria-expanded", String(open));
    };

    const spin = (el) => {
      el.classList.remove("is-spinning");
      void el.offsetWidth;
      el.classList.add("is-spinning");
    };

    const arrange = (choice, animate) => {
      const els = orders[choice].map((id) => document.getElementById(id)).filter(Boolean);
      const before = new Map(els.map((el) => [el, el.getBoundingClientRect().top]));
      els.forEach((el) => main.appendChild(el));
      if (contactEmail) {
        contactEmail.setAttribute("href", choice === "demo"
          ? "mailto:mark@aequumlabs.com?subject=Introduction%20and%20Callbook%20demo"
          : contactHref);
      }
      choices.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.hostChoice === choice)));
      reset.hidden = choice === "all";
      if (!animate) return;
      // Slide each section from where it was to where it now sits.
      els.forEach((el) => {
        const dy = before.get(el) - el.getBoundingClientRect().top;
        if (dy) {
          el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }],
            { duration: 900, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
        }
      });
    };

    choices.forEach((button) => {
      button.addEventListener("click", () => {
        const choice = button.dataset.hostChoice;
        clearTimeout(closeTimer);
        sessionStorage.setItem("ae-host-choice", choice);
        track("host_choice", { choice });
        say.textContent = replies[choice];
        if (reduceMotion) {
          arrange(choice, false);
        } else {
          spin(bot);
          setTimeout(() => arrange(choice, true), 450);
        }
        const target = choice === "all" ? document.getElementById("top") : document.getElementById(orders[choice][0]);
        setTimeout(() => {
          target.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
        }, reduceMotion ? 0 : 1400);
        closeTimer = setTimeout(() => {
          setOpen(false);
          spin(badge);
        }, 3200);
      });
    });

    host.querySelector(".host-close").addEventListener("click", () => {
      clearTimeout(closeTimer);
      setOpen(false);
      sessionStorage.setItem("ae-host-closed", "1");
      track("host_close", {});
      badge.focus();
    });

    badge.addEventListener("click", () => {
      say.textContent = sessionStorage.getItem("ae-host-choice") ? "Want to see the page another way?" : greeting;
      setOpen(true);
      panel.querySelector("[data-host-choice]").focus();
    });

    const saved = sessionStorage.getItem("ae-host-choice");
    host.hidden = false;
    if (saved && orders[saved]) {
      arrange(saved, false);
      setOpen(false);
    } else if (sessionStorage.getItem("ae-host-closed")) {
      setOpen(false);
    } else {
      setOpen(false);
      setTimeout(() => setOpen(true), 1500);
    }
  }

  // Scroll reveals: content eases into place as it enters the viewport. Skipped
  // entirely for reduced motion or old browsers, so nothing is ever left hidden.
  if (reduceMotion || !("IntersectionObserver" in window)) return;

  // Containers first; anything inside an element that already reveals is skipped,
  // so nothing animates twice.
  const selectors = [
    ".package-list > *",
    ".flow > *",
    ".usecases-layout > *",
    ".principles > *",
    ".about-layout > *",
    ".contact-layout > *",
    ".band .eyebrow, .band .section-title, .band .section-intro",
  ];

  const targets = [];
  selectors.forEach((selector) => {
    document.querySelectorAll(selector).forEach((el) => {
      if (el.closest(".reveal")) return;
      el.classList.add("reveal");
      targets.push(el);
    });
  });

  // Stagger siblings: each element waits a beat after the one before it.
  targets.forEach((el) => {
    const siblings = Array.from(el.parentElement.children).filter((c) =>
      c.classList.contains("reveal")
    );
    el.style.setProperty("--i", String(siblings.indexOf(el)));
  });

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.12 }
  );

  targets.forEach((el) => observer.observe(el));
  root.classList.add("motion");
});

