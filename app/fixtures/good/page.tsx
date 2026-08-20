import type { Metadata } from "next";
import Link from "next/link";
import { absolutePublicUrl } from "../public-base";
import styles from "./good.module.css";

export const metadata: Metadata = {
  title: "Meridian Field Pack | Northstar Supply",
  description: "A server-rendered, agent-readable product fixture for the Meridian Field Pack.",
};

function productData(canonicalUrl: string, imageUrl: string) {
  return {
  "@context": "https://schema.org",
  "@type": "Product",
  "@id": `${canonicalUrl}#product`,
  name: "Meridian Field Pack",
  description: "A weather-ready 18-liter day pack with a suspended laptop sleeve, field-repairable hardware, and a lifetime repair promise.",
  image: [imageUrl],
  sku: "NS-MFP-24-SAGE",
  mpn: "MFP-24-SAGE",
  brand: { "@type": "Brand", name: "Northstar Supply" },
  color: "Alpine Sage",
  material: "Recycled 420D ripstop nylon",
  category: "Daypacks",
  aggregateRating: {
    "@type": "AggregateRating",
    ratingValue: "4.8",
    reviewCount: 127,
    bestRating: 5,
    worstRating: 1,
  },
  offers: {
    "@type": "Offer",
    url: canonicalUrl,
    price: "148.00",
    priceCurrency: "USD",
    availability: "https://schema.org/InStock",
    itemCondition: "https://schema.org/NewCondition",
    seller: { "@type": "Organization", name: "Northstar Supply" },
    shippingDetails: {
      "@type": "OfferShippingDetails",
      shippingRate: { "@type": "MonetaryAmount", value: "0.00", currency: "USD" },
      shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
      deliveryTime: {
        "@type": "ShippingDeliveryTime",
        handlingTime: { "@type": "QuantitativeValue", minValue: 0, maxValue: 1, unitCode: "DAY" },
        transitTime: { "@type": "QuantitativeValue", minValue: 2, maxValue: 4, unitCode: "DAY" },
      },
    },
    hasMerchantReturnPolicy: {
      "@type": "MerchantReturnPolicy",
      applicableCountry: "US",
      returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
      merchantReturnDays: 30,
      returnMethod: "https://schema.org/ReturnByMail",
      returnFees: "https://schema.org/FreeReturn",
    },
  },
  };
}

export default function GoodFixturePage() {
  const canonicalUrl = absolutePublicUrl("/fixtures/good");
  const imageUrl = absolutePublicUrl("/fixtures/good/product-image");
  const product = productData(canonicalUrl, imageUrl);

  return (
    <>
      <link rel="canonical" href={canonicalUrl} />
      <meta property="og:type" content="product" />
      <meta property="og:title" content="Meridian Field Pack" />
      <meta property="og:description" content="Weather-ready 18-liter day pack from Northstar Supply." />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:image" content={imageUrl} />
      <meta property="product:brand" content="Northstar Supply" />
      <meta property="product:retailer_item_id" content="NS-MFP-24-SAGE" />
      <meta property="product:price:amount" content="148.00" />
      <meta property="product:price:currency" content="USD" />
      <meta property="product:availability" content="in stock" />
      <script type="application/ld+json">
        {JSON.stringify(product).replace(/</g, "\\u003c")}
      </script>

      <div className={styles.storefront}>
        <header className={styles.storeHeader}>
          <a className={styles.brand} href="/fixtures/good" aria-label="Northstar Supply home">
            <span aria-hidden="true">N/S</span> Northstar Supply
          </a>
          <nav aria-label="Store navigation">
            <a href="#details">Field notes</a>
            <a href="#shipping">Shipping</a>
            <a href="#returns">Repairs &amp; returns</a>
          </nav>
        </header>

        <main>
          <nav className={styles.crumbs} aria-label="Breadcrumb">
            <a href="/fixtures/good">Packs</a><span aria-hidden="true">/</span><span>Day packs</span>
          </nav>

          <article className={styles.product}>
            <figure className={styles.gallery}>
              <div id="product-image" className={styles.productImage} role="img" aria-label="Alpine Sage Meridian Field Pack shown from the front">
                <span className={styles.packTop} aria-hidden="true" />
                <span className={styles.packBody} aria-hidden="true"><span>N/S</span></span>
                <span className={styles.strapLeft} aria-hidden="true" />
                <span className={styles.strapRight} aria-hidden="true" />
              </div>
              <figcaption>Meridian Field Pack · Alpine Sage · 18 L</figcaption>
            </figure>

            <section className={styles.purchase} aria-labelledby="product-name">
              <p className={styles.eyebrow}>Northstar Supply · Trail Series</p>
              <h1 id="product-name">Meridian Field Pack</h1>
              <p className={styles.rating}>
                <span aria-label="Rated 4.8 out of 5">★★★★★</span>{" "}
                <a href="#reviews">4.8 from 127 reviews</a>
              </p>
              <p className={styles.description}>A weather-ready 18-liter day pack with a suspended laptop sleeve, field-repairable hardware, and a lifetime repair promise.</p>
              <p className={styles.price}><data value="148.00">$148.00</data> <span>USD</span></p>
              <p className={styles.stock}><span aria-hidden="true" /> In stock — ready to ship</p>

              <form className={styles.cartForm} action="/fixtures/cart" method="post" data-agent-action="add-to-cart" data-owned-fixture="northstar-cart-v1">
                <input type="hidden" name="sku" value="NS-MFP-24-SAGE" />
                <fieldset className={styles.variants}>
                  <legend>Color</legend>
                  <div>
                    <label className={styles.active}>
                      <input type="radio" name="variant" value="alpine-sage" defaultChecked />
                      Alpine Sage
                    </label>
                    <label className={styles.unavailable}>
                      <input type="radio" name="variant" value="canyon-ochre" disabled />
                      Canyon Ochre <span>Unavailable in demo</span>
                    </label>
                    <label className={styles.unavailable}>
                      <input type="radio" name="variant" value="night-ink" disabled />
                      Night Ink <span>Unavailable in demo</span>
                    </label>
                  </div>
                </fieldset>
                <label htmlFor="quantity">Quantity</label>
                <select id="quantity" name="quantity" defaultValue="1">
                  <option value="1">1</option><option value="2">2</option><option value="3">3</option>
                </select>
                <label htmlFor="gift-message">Gift message (optional)</label>
                <textarea id="gift-message" name="giftMessage" maxLength={180} placeholder="Add a short note for the recipient" />
                <button type="submit">Add Meridian Field Pack to cart</button>
                <small>Demo checkout only. This fixture never takes payment or creates an order.</small>
              </form>

              <ul className={styles.assurances} aria-label="Purchase assurances">
                <li id="shipping"><strong>Free US shipping.</strong> Order by 2:00 PM Pacific on business days for same-day dispatch; typical delivery is 2–4 business days.</li>
                <li id="returns"><strong>30-day free returns.</strong> <a href="#return-policy">Read the return policy</a>.</li>
              </ul>
            </section>
          </article>

          <section id="details" className={styles.details} aria-labelledby="details-title">
            <div><p className={styles.eyebrow}>Built for the useful miles</p><h2 id="details-title">Field specifications</h2><p>Balanced for a day outside and organized enough for the train home. Replaceable buckles and a repairable shell extend its working life.</p></div>
            <dl>
              <div><dt>Capacity</dt><dd>18 liters</dd></div>
              <div><dt>Dimensions</dt><dd>17.5 × 10.5 × 6.5 in</dd></div>
              <div><dt>Weight</dt><dd>1.7 lb</dd></div>
              <div><dt>Material</dt><dd>Recycled 420D ripstop nylon</dd></div>
              <div><dt>Laptop sleeve</dt><dd>Suspended, fits up to 15 in</dd></div>
              <div><dt>Weather rating</dt><dd>Water-resistant, PFC-free finish</dd></div>
            </dl>
          </section>

          <section id="reviews" className={styles.reviews} aria-labelledby="reviews-title">
            <p className={styles.eyebrow}>Trail-tested</p><h2 id="reviews-title">127 verified customer reviews</h2>
            <blockquote>“The pockets are where I expect them, and it stays comfortable through a full day.”<footer>— Rowan M., verified owner</footer></blockquote>
          </section>
          <section id="return-policy" className={styles.policy} aria-labelledby="policy-title">
            <h2 id="policy-title">Returns and repairs</h2><p>Unused items may be returned by mail within 30 days of delivery for a full refund with a prepaid US label. Normal wear is eligible for our lifetime repair assessment.</p>
          </section>
        </main>

        <footer className={styles.storeFooter}><p>Northstar Supply is a fictional storefront built for safe audit testing.</p><Link href="/">Return to Agent Readiness Auditor</Link></footer>
      </div>
    </>
  );
}
