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
    const SWAP_MS = 600; // longer than the 0.45s fade in styles.css
    let nextClip = 0;
    let onLogo = true;
    let paused = false;
    let logoTimer = null;
    let swapTimer = null;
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
      // Load the next clip while the logo plays, but only once the finished
      // video has faded out: swapping it sooner shows the next clip's first
      // frame through the fade.
      const clip = bank[nextClip];
      clearTimeout(swapTimer);
      if (video.getAttribute("src") !== clip.src) {
        swapTimer = setTimeout(() => {
          video.src = clip.src;
          video.load();
        }, SWAP_MS);
      }
      clearTimeout(logoTimer);
      if (!paused) logoTimer = setTimeout(showVideo, LOGO_MS);
    };

    const showVideo = () => {
      const clip = bank[nextClip];
      clearTimeout(swapTimer);
      if (video.getAttribute("src") !== clip.src) video.src = clip.src;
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

  // Contact form: sent through Formspree without leaving the page, so no email
  // address appears anywhere on the site. Service buttons and Ike's demo
  // choice preset the topic. Without JavaScript the form still posts normally.
  const contactForm = document.querySelector("[data-contact-form]");
  const setTopic = (topic) => {
    if (!contactForm || !topic) return;
    const select = contactForm.querySelector("#cf-topic");
    if ([...select.options].some((o) => o.value === topic)) select.value = topic;
    contactForm.querySelector('[name="_subject"]').value = `aequumlabs.com: ${select.value}`;
  };
  if (contactForm) {
    const status = contactForm.querySelector(".form-status");
    const sendButton = contactForm.querySelector('button[type="submit"]');
    contactForm.querySelector("#cf-topic").addEventListener("change", (e) => setTopic(e.target.value));

    document.querySelectorAll("[data-topic]").forEach((link) => {
      link.addEventListener("click", () => {
        setTopic(link.dataset.topic);
        setTimeout(() => contactForm.querySelector("#cf-name").focus({ preventScroll: true }), 700);
      });
    });

    contactForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      sendButton.disabled = true;
      sendButton.textContent = "Sending…";
      status.textContent = "";
      try {
        const response = await fetch(contactForm.action, {
          method: "POST",
          body: new FormData(contactForm),
          headers: { Accept: "application/json" },
        });
        if (!response.ok) throw new Error(String(response.status));
        contactForm.classList.add("is-sent");
        status.textContent = "Thanks! Your message is on its way, and I'll reply by email soon.";
        track("form_submit", { topic: contactForm.querySelector("#cf-topic").value });
        document.dispatchEvent(new CustomEvent("ae:contact-sent"));
        contactForm.reset();
      } catch (e) {
        status.textContent = "Sorry, the message didn't go through. Please try again, or message me on LinkedIn.";
        track("form_error", {});
      } finally {
        sendButton.disabled = false;
        sendButton.textContent = "Send message";
      }
    });
  }

  // Sticky offsets: how much of the top of the window the sticky header (and
  // Ike's pinned band) cover, and how tall the footer is. CSS uses these so
  // jumping to a section lands just below the sticky bars, and so the contact
  // section can fill the screen when it's the last thing on the page.
  const stickyHeader = document.querySelector(".site-header");
  const footer = document.querySelector(".site-footer");
  const updateStickVars = () => {
    const root = document.documentElement.style;
    const headerH = stickyHeader && getComputedStyle(stickyHeader).position === "sticky" ? stickyHeader.offsetHeight : 0;
    const band = document.querySelector("[data-ike]");
    const bandPos = band && !band.classList.contains("is-dismissed") ? getComputedStyle(band).position : "";
    const bandH = bandPos === "sticky" || bandPos === "fixed" ? band.offsetHeight : 0;
    root.setProperty("--header-h", `${headerH}px`);
    root.setProperty("--stick-h", `${headerH + bandH}px`);
    root.setProperty("--footer-h", `${footer ? footer.offsetHeight : 0}px`);
  };
  updateStickVars();
  window.addEventListener("resize", updateStickVars);

  // Ike, the page guide: asks what the visitor is here for, then visibly moves
  // the most useful sections to the top. Every section stays on the page; only
  // the order changes. The choice lasts for this browser session.
  //
  // Ike's life: he always hovers (CSS); his expression follows the moment
  // (waving hello, curious while waiting, excited when an option is pointed
  // at, presenting when done, reassuring on reset or dismiss, celebrating when
  // someone reaches out); he spins to his back while he works; and on desktop
  // he leans slightly toward the pointer.
  const ike = document.querySelector("[data-ike]");
  if (ike) {
    const main = document.querySelector("main");
    const say = ike.querySelector(".ike-say");
    const figure = ike.querySelector(".ike-figure");
    const poses = new Map([...ike.querySelectorAll(".ike-pose")].map((img) => [img.dataset.pose, img]));
    const choices = ike.querySelectorAll("[data-ike-choice]");
    const greeting = say.textContent;
    const orders = {
      all: ["services", "callbook", "about", "why-aequum", "contact"],
      company: ["why-aequum", "services", "callbook", "about", "contact"],
      mark: ["about", "why-aequum", "services", "callbook", "contact"],
      demo: ["contact", "callbook", "services", "about", "why-aequum"],
    };
    const names = {
      services: "the services", callbook: "Callbook in practice", about: "Mark's background",
      "why-aequum": "the Aequum Labs story", contact: "how to reach Mark",
    };
    const labels = {
      company: "learning about Aequum Labs",
      mark: "getting to know Mark",
      demo: "an introduction and demo",
    };
    const demoCopy = document.querySelectorAll("[data-ike-demo]");
    demoCopy.forEach((el) => { el.dataset.ikeDefault = el.textContent.trim().replace(/\s+/g, " "); });
    let busy = false;
    let chosen = sessionStorage.getItem("ae-ike-choice");
    let restingPose = "waving-hello";
    let idleTimer = null;

    // Expressions ---------------------------------------------------------------
    const setPose = (name) => {
      if (!poses.has(name)) return;
      poses.forEach((img, key) => img.classList.toggle("is-on", key === name));
    };
    const rest = (name) => { restingPose = name; setPose(name); };

    // A turn: squeeze to edge-on, swap the view, open back out. Through the side
    // view to the back (no chest mark there), hold while working, then back to
    // the front in the given pose.
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const squeeze = (to, ms) => {
      figure.style.transition = `rotate 0.5s ease, scale ${ms}ms ${to === 0 ? "ease-in" : "ease-out"}`;
      figure.style.scale = `${to} 1`;
      return wait(ms);
    };
    const turnAround = async () => {
      await squeeze(0, 110); setPose("side");
      await squeeze(1, 110); await squeeze(0, 110); setPose("back");
      await squeeze(1, 120);
    };
    const turnBack = async (pose) => {
      await squeeze(0, 110); setPose("side");
      await squeeze(1, 100); await squeeze(0, 100); setPose(pose);
      await squeeze(1, 160);
      figure.style.removeProperty("scale");
      figure.style.removeProperty("transition");
      restingPose = pose;
    };

    // While waiting for a choice: curious after a few seconds, with an
    // occasional wave so he doesn't feel frozen (a few times at most).
    const startIdle = () => {
      clearTimeout(idleTimer);
      if (chosen || reduceMotion) return;
      let waves = 0;
      const tick = () => {
        if (chosen || busy) return;
        if (restingPose === "curious" && waves < 3) {
          waves += 1;
          setPose("waving-hello");
          idleTimer = setTimeout(() => { setPose("curious"); idleTimer = setTimeout(tick, 11000); }, 1600);
        } else {
          rest("curious");
          idleTimer = setTimeout(tick, 11000);
        }
      };
      idleTimer = setTimeout(tick, 6000);
    };

    // Excited when an option is pointed at or focused.
    ike.querySelectorAll(".ike-options button").forEach((button) => {
      const on = () => { if (!busy) setPose("excited"); };
      const off = () => { if (!busy) setPose(restingPose); };
      button.addEventListener("mouseenter", on);
      button.addEventListener("focus", on);
      button.addEventListener("mouseleave", off);
      button.addEventListener("blur", off);
    });

    // Lean toward the pointer while it's over the band (desktop only).
    if (!reduceMotion && window.matchMedia("(pointer: fine)").matches) {
      ike.addEventListener("pointermove", (event) => {
        const box = figure.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const lean = Math.max(-1, Math.min(1, dx / 500)) * 6;
        figure.style.setProperty("--lean", `${lean.toFixed(2)}deg`);
      });
      ike.addEventListener("pointerleave", () => figure.style.setProperty("--lean", "0deg"));
    }

    // Floating (tablet and desktop, before a choice): once the full band has
    // scrolled up under the nav, a slim strip takes over, fixed under the nav.
    // A spacer keeps the band's place so the page never jumps.
    const spacer = document.querySelector(".ike-spacer");
    const wide = window.matchMedia("(min-width: 48rem)");
    const floatLine = "Want me to arrange this page for you?";
    let floating = false;

    // Hide the spacer without moving what the visitor is looking at.
    const dropSpacer = () => {
      if (!spacer || spacer.hidden) return;
      const before = main.getBoundingClientRect().top;
      spacer.hidden = true;
      const shift = main.getBoundingClientRect().top - before;
      if (shift) window.scrollBy({ top: shift, behavior: "instant" });
    };

    const setFloating = (on) => {
      if (on === floating || !spacer) return;
      floating = on;
      if (on) {
        spacer.style.height = `${ike.offsetHeight}px`;
        spacer.hidden = false;
        ike.classList.add("is-floating");
        say.textContent = floatLine;
      } else {
        ike.classList.remove("is-floating", "is-changing");
        spacer.hidden = true;
        if (!chosen) say.textContent = greeting;
      }
      updateStickVars();
    };

    const checkFloat = () => {
      if (chosen || busy || ike.classList.contains("is-dismissed") || !wide.matches) {
        if (floating && !busy && !chosen && !ike.classList.contains("is-dismissed")) setFloating(false);
        return;
      }
      const headerBottom = stickyHeader ? stickyHeader.getBoundingClientRect().bottom : 0;
      const ref = floating ? spacer : ike;
      setFloating(ref.getBoundingClientRect().bottom < headerBottom);
    };
    window.addEventListener("scroll", checkFloat, { passive: true });
    window.addEventListener("resize", checkFloat);

    ike.querySelector(".ike-showme").addEventListener("click", () => {
      ike.classList.add("is-changing");
      say.textContent = "Sure. What would you like to see?";
      rest("curious");
      const first = ike.querySelector(".ike-options button");
      if (first) first.focus();
    });

    // Arranging ---------------------------------------------------------------
    const settle = (choice) => {
      demoCopy.forEach((el) => {
        el.textContent = choice === "demo" ? el.dataset.ikeDemo : el.dataset.ikeDefault;
      });
      const topicSelect = document.getElementById("cf-topic");
      if (choice === "demo") setTopic("Introduction and demo");
      else if (topicSelect && topicSelect.value === "Introduction and demo") setTopic("A general question");
      choices.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.ikeChoice === choice && choice !== "all")));
    };

    const pinnedLine = (choice) => (choice === "all"
      ? "The page is in its usual order. Want me to arrange it for you?"
      : `I arranged this page for ${labels[choice]}.`);

    const pin = (choice) => {
      ike.classList.add("is-pinned");
      ike.classList.remove("is-changing");
      say.textContent = pinnedLine(choice);
      updateStickVars();
    };

    const arrange = (choice) => {
      const els = orders[choice].map((id) => document.getElementById(id)).filter(Boolean);
      const before = new Map(els.map((el) => [el, el.getBoundingClientRect().top]));
      els.forEach((el) => main.appendChild(el));
      return els.filter((el) => Math.abs(before.get(el) - el.getBoundingClientRect().top) > 1)
        .map((el) => ({ el, dy: before.get(el) - el.getBoundingClientRect().top }));
    };

    const run = (choice) => {
      if (busy) return;
      busy = true;
      chosen = choice;
      clearTimeout(idleTimer);
      sessionStorage.setItem("ae-ike-choice", choice);
      track("ike_choice", { choice });
      const endPose = choice === "all" ? "reassuring" : "presenting";

      if (reduceMotion) {
        if (floating) {
          floating = false;
          ike.classList.remove("is-floating");
          dropSpacer();
        }
        arrange(choice);
        settle(choice);
        pin(choice);
        rest(endPose);
        busy = false;
        return;
      }

      const firstName = choice === "all" ? "" : names[orders[choice][0]];
      if (floating) {
        floating = false;
        ike.classList.remove("is-floating");
        dropSpacer();
      }
      ike.classList.add("is-pinned", "is-working");
      ike.classList.remove("is-changing");
      updateStickVars();
      say.textContent = choice === "all" ? "Putting everything back…" : "On it! Let me rearrange the page for you…";
      turnAround();

      // Bring the top of the content into view so the move can be seen.
      const hero = document.getElementById("top");
      const startY = hero.offsetTop + hero.offsetHeight - window.innerHeight * 0.35;
      window.scrollTo({ top: Math.max(0, startY), behavior: "smooth" });

      setTimeout(() => {
        if (choice !== "all") say.textContent = `Moving ${firstName} to the top…`;
        const moved = arrange(choice);
        moved.forEach(({ el, dy }) => {
          el.classList.add("ike-moving");
          el.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }],
            { duration: 1100, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
          setTimeout(() => el.classList.remove("ike-moving"), 2400);
        });
      }, 700);

      setTimeout(() => {
        settle(choice);
        turnBack(endPose);
        const target = choice === "all" ? hero : document.getElementById(orders[choice][0]);
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        say.textContent = choice === "all" ? "Done. Everything is back in its usual place." : "Done! Here's what I picked for you.";
      }, 2100);

      setTimeout(() => {
        ike.classList.remove("is-working");
        pin(choice);
        busy = false;
      }, 3600);
    };

    choices.forEach((button) => {
      button.addEventListener("click", () => run(button.dataset.ikeChoice));
    });

    ike.querySelector(".ike-change").addEventListener("click", () => {
      ike.classList.toggle("is-changing");
      const open = ike.classList.contains("is-changing");
      say.textContent = open ? "Sure. What would you like to see?" : pinnedLine(chosen || "all");
      rest(open ? "curious" : "presenting");
    });

    // Celebrate briefly when someone sends a message.
    let cheerTimer = null;
    document.addEventListener("ae:contact-sent", () => {
      if (busy || ike.classList.contains("is-dismissed")) return;
      clearTimeout(cheerTimer);
      const before = say.textContent;
      setPose("celebrating");
      say.textContent = "Great! Mark will be glad to hear from you.";
      cheerTimer = setTimeout(() => { setPose(restingPose); say.textContent = before; }, 3000);
    });

    // Dismiss: a reassuring word, then he floats off and the band closes. He
    // stays away for the rest of this session (a new tab starts fresh).
    ike.querySelector(".ike-dismiss").addEventListener("click", () => {
      sessionStorage.setItem("ae-ike-dismissed", "1");
      track("ike_dismiss", {});
      clearTimeout(idleTimer);
      const close = () => {
        ike.classList.add("is-dismissed");
        ike.classList.remove("is-floating");
        floating = false;
        dropSpacer();
        updateStickVars();
      };
      if (reduceMotion) { close(); return; }
      busy = true;
      rest("reassuring");
      say.textContent = "No problem. I'll stay out of the way.";
      setTimeout(() => ike.classList.add("is-leaving"), 1100);
      setTimeout(() => {
        const h = ike.offsetHeight;
        ike.style.overflow = "hidden";
        ike.animate([{ height: `${h}px` }, { height: "0px", paddingBlock: "0", borderWidth: "0" }],
          { duration: 350, easing: "ease-in", fill: "forwards" });
        setTimeout(close, 360);
      }, 1900);
    });
    if (sessionStorage.getItem("ae-ike-dismissed")) {
      ike.classList.add("is-dismissed");
      updateStickVars();
    }

    if (chosen && orders[chosen]) {
      arrange(chosen);
      settle(chosen);
      pin(chosen);
      rest(chosen === "all" ? "reassuring" : "presenting");
    } else {
      chosen = null;
      say.textContent = greeting;
      rest("waving-hello");
      startIdle();
      checkFloat();
    }
  }

  // Ike peeks up from behind the footer when the contact section comes into view.
  const peekSection = document.querySelector(".contact");
  if (peekSection && "IntersectionObserver" in window) {
    const peekWatch = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          peekSection.classList.add("is-peeking");
          peekWatch.disconnect();
        }
      });
    }, { threshold: 0.35 });
    peekWatch.observe(peekSection);
  } else if (peekSection) {
    peekSection.classList.add("is-peeking");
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

