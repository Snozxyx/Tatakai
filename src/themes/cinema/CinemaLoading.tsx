import { useTranslation } from 'react-i18next';

export function CinemaLoading({ page = false, label, placeholder = false }: { page?: boolean; label?: string; placeholder?: boolean }) {
  const { t } = useTranslation();
  const Element = placeholder ? 'span' : 'p';
  return <Element className="cinema-loading" data-page={page || undefined} data-placeholder={placeholder || undefined} role="status">
    {label || t('common.loading', 'Loading…')}
  </Element>;
}
