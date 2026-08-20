import Link from "next/link";
import styles from "./broken.module.css";

type Props = { searchParams: Promise<{ regressed?: string | string[] }> };

export default async function BrokenFixturePage({ searchParams }: Props) {
  const query = await searchParams;
  const regressed = query.regressed === "1";

  return (
    <div className={styles.storefront}>
      <header className={styles.header}>
        <a href="/fixtures/broken">FOGLINE GOODS</a>
        <div aria-label="Store links"><span>New</span><span>Archive</span><span>Bag (0)</span></div>
      </header>
      <main className={styles.product}>
        <section className={styles.visual} aria-label="Drift Shell product photography placeholder">
          <div className={styles.jacket} aria-hidden="true"><span /></div><p>FIG. 04 / COASTAL LAYER</p>
        </section>
        <section className={styles.info}>
          <p className={styles.collection}>Fogline / Weather Dept.</p>
          <h1>Drift Shell</h1>
          <div className={styles.price}>two forty / USD</div>
          <p className={styles.copy}>Cut wide for wet switchbacks and late ferries. A quiet shell with a high collar and taped interior.</p>
          {!regressed ? <div className={styles.material}>3-layer recycled nylon · smoke blue</div> : null}
          <div className={styles.choice}><span>S</span><span>M</span><span>L / selected</span><span>XL</span></div>
          <div className={styles.conflict}><span>Almost gone</span><span>Not available right now</span></div>
          <button type="button" className={styles.ambiguousButton}>Do it</button>
          <p className={styles.note}>Questions? Read the room, then the field notes.</p>
        </section>
      </main>
      <footer className={styles.footer}><p>Fogline Goods is a deliberately machine-hostile audit fixture.</p><Link href="/">Back to the auditor</Link></footer>
    </div>
  );
}
