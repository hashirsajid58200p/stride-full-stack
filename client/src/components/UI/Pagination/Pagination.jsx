import styles from './Pagination.module.css';

const Pagination = ({ totalPages, current, onPageChange }) => {
  if (totalPages <= 1) return null;

  return (
    <nav className={styles["pagination-container"]} aria-label="Pagination">
      <button
        type="button"
        className={styles["page-btn"]}
        aria-label="Previous page"
        disabled={current === 1}
        onClick={() => onPageChange(current - 1)}
      >
        <i className="bi bi-chevron-left" aria-hidden="true"></i>
      </button>
      {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
        <button
          key={p}
          type="button"
          className={`${styles["page-btn"]} ${current === p ? styles.active : ""}`}
          aria-label={`Page ${p}`}
          aria-current={current === p ? "page" : undefined}
          onClick={() => onPageChange(p)}
        >
          {p}
        </button>
      ))}
      <button
        type="button"
        className={styles["page-btn"]}
        aria-label="Next page"
        disabled={current === totalPages}
        onClick={() => onPageChange(current + 1)}
      >
        <i className="bi bi-chevron-right" aria-hidden="true"></i>
      </button>
    </nav>
  );
};

export default Pagination;
