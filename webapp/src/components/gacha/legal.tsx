const DISCORD = "https://t.co/up7uKq83b0";

type Section = {
  id: string;
  kicker: string;
  title: string;
  body: string[];
  links?: { href: string; label: string }[];
};

const PRIVACY: Section[] = [
  {
    id: "01",
    kicker: "This website",
    title: "When you visit",
    body: [
      "Myra’s Hub has no visitor accounts, contact forms, or checkout. Fonts and pictures on the hub are served with the site.",
      "Nothing you type into a wheel is sent to a server of ours, except a custom background link, which this site fetches so it can be shown.",
      "The host that delivers these pages processes technical information, including IP addresses and requests, to show the site and limit abuse.",
    ],
  },
  {
    id: "02",
    kicker: "Your browser",
    title: "The 18+ choice",
    body: [
      "The age gate is a choice you make before you enter. Only that you continued is remembered for the visit. No name, birth date, or identity document is saved. You can remove anything this site stored by clearing this site’s browser data.",
      "If you turn sound on or off, that choice stays on this device until you clear the site’s data. A saved wheel library and a hit list, if you use them, stay in this browser the same way.",
      "Unlocking the forge stores a cookie on this device for about 30 days so the forge does not ask again. The password itself is not written into that cookie.",
      "A sealed wheel is carried in the page link. Anyone with that link can open that wheel. Reading this page does not confirm your age.",
    ],
  },
  {
    id: "03",
    kicker: "External links",
    title: "Outside the hub",
    body: [
      "X, Discord, and Throne are separate services with their own privacy policies. Payments take place on those services. This website does not receive your card details.",
    ],
    links: [
      { href: "https://x.com/en/privacy", label: "X privacy" },
      { href: "https://discord.com/privacy", label: "Discord privacy" },
    ],
  },
  {
    id: "04",
    kicker: "Contact",
    title: "A question about this site?",
    body: ["Contact Myra on Discord for questions about this website’s privacy."],
  },
];

const TERMS: Section[] = [
  {
    id: "01",
    kicker: "Who it is for",
    title: "Adults only",
    body: [
      "Myra’s Hub is an adult space. It is only for people who are 18 or older, and of legal age to view this where they live. If that is not you, leave.",
      "Everything here is play between consenting adults. Nothing on this site is a promise, a piece of advice, or a service you can claim.",
    ],
  },
  {
    id: "02",
    kicker: "Gifts",
    title: "Gifts and tributes",
    body: [
      "Tributes and gifts are voluntary. They do not buy content, attention, a reply, or any service, unless that was agreed with Myra beforehand.",
      "Payments take place on other services, such as Throne, under their own terms. Once sent, a gift is final: this website does not refund it.",
      "Only send what you can afford. You are responsible for your own spending.",
    ],
  },
  {
    id: "03",
    kicker: "The wheel",
    title: "Spins and sealed links",
    body: [
      "A pull is part of the play. Landing on an amount does not create a debt, and it does not buy a reply.",
      "A sealed link is a wheel someone chose to send. Opening it does not oblige you to pay. Forging a wheel builds a link. It does not take money on this site.",
    ],
  },
  {
    id: "04",
    kicker: "Other services",
    title: "Outside the hub",
    body: ["X, Discord, and Throne are separate services with their own terms. Myra does not run them and is not responsible for them."],
    links: [
      { href: "https://x.com/en/tos", label: "X terms" },
      { href: "https://discord.com/terms", label: "Discord terms" },
    ],
  },
  {
    id: "05",
    kicker: "Myra’s work",
    title: "Her words and pictures",
    body: ["The words, name, and pictures of this hub are Myra’s. Share links to the hub freely. Do not pass her work off as yours or sell it."],
  },
  {
    id: "06",
    kicker: "The small print",
    title: "Changes and contact",
    body: [
      "As far as the law allows, Myra is not liable for any loss caused by using this website, its wheel, or its links.",
      "These terms can change. The date at the top shows the current version, and using the site after a change means you accept it.",
    ],
  },
];

const CARDS = {
  privacy: [
    { id: "01", kicker: "This website", line: "No account or checkout" },
    { id: "02", kicker: "Your browser", line: "What this device remembers" },
    { id: "04", kicker: "Questions", line: "Contact Myra on Discord" },
  ],
  terms: [
    { id: "01", kicker: "Who it is for", line: "Adults only, 18 and over" },
    { id: "02", kicker: "Gifts", line: "Voluntary and final" },
    { id: "03", kicker: "The wheel", line: "A pull is not a debt" },
  ],
};

export function Legal({
  page,
  onBack,
  onSwitch,
}: {
  page: "privacy" | "terms";
  onBack: () => void;
  onSwitch: (page: "privacy" | "terms") => void;
}) {
  const privacy = page === "privacy";
  const sections = privacy ? PRIVACY : TERMS;
  const cards = CARDS[page];

  return (
    <article className="legal" id="legal-top">
      <header className="legal-top">
        <p className="mono-label">Myra’s Hub / {privacy ? "Privacy" : "Terms"}</p>
        <button type="button" className="btn btn-text" onClick={onBack}>
          Back to the hub
        </button>
      </header>

      <div className="legal-cards">
        {cards.map((card) => (
          <a key={card.id} className="legal-card" href={`#${page}-${card.id}`}>
            <span>
              {card.id} / {card.kicker}
            </span>
            <strong>{card.line}</strong>
          </a>
        ))}
      </div>

      <div className="legal-split">
        <nav className="legal-index" aria-label="In this file">
          <p>In this file</p>
          {sections.map((section) => (
            <a key={section.id} href={`#${page}-${section.id}`}>
              <span>{section.id}</span>
              {section.title}
            </a>
          ))}
        </nav>

        <div className="legal-copy">
          <p className="mono-label">{privacy ? "The hub files / 01" : "The hub files / 02"}</p>
          <h1>{privacy ? "Privacy" : "Terms"}</h1>
          <p className="legal-lead">{privacy ? "A few words about privacy on this site." : "The rules of the hub, in plain words."}</p>
          <p className="hint">Last updated 29 October 2026</p>

          {sections.map((section) => (
            <section key={section.id} id={`${page}-${section.id}`}>
              <p className="mono-label">
                {section.id} / {section.kicker}
              </p>
              <h2>{section.title}</h2>
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.links ? (
                <p className="legal-links">
                  {section.links.map((link) => (
                    <a key={link.href} href={link.href} target="_blank" rel="noreferrer noopener">
                      {link.label}
                    </a>
                  ))}
                </p>
              ) : null}
            </section>
          ))}

          <a className="legal-discord" href={DISCORD} target="_blank" rel="noreferrer noopener">
            <span className="legal-discord-mark" aria-hidden="true">
              D
            </span>
            <span>
              <span className="mono-label">Myra / Discord</span>
              <strong>goddess_myra</strong>
              <span>{privacy ? "Send a message about privacy." : "Send a message about these terms."}</span>
            </span>
            <span className="legal-discord-go">Open Discord</span>
          </a>
        </div>
      </div>

      <footer className="legal-foot">
        <p>
          <span>Myra’s Hub</span> {privacy ? "the details, in plain sight." : "play has manners."}
        </p>
        <button type="button" className="btn btn-text" onClick={() => onSwitch(privacy ? "terms" : "privacy")}>
          {privacy ? "Terms" : "Privacy"}
        </button>
        <a href="#legal-top">Back to top</a>
      </footer>
    </article>
  );
}
