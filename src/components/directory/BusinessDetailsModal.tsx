import React from 'react';
import { Store } from 'lucide-react';
import {
  ListingDetailsView,
  formatSafeDate,
  getCoordsMapUrl,
  getSafeGovernorateName,
  safeText,
} from './ListingDetailsView';
import type { DirectoryListing } from '../../types';

export { safeText, getSafeGovernorateName, formatSafeDate, getCoordsMapUrl };

interface BusinessDetailsModalProps {
  listing: DirectoryListing;
  categoryLabel: string;
  CategoryIcon?: React.ComponentType<{ className?: string }>;
  onClose: () => void;
}

export function BusinessDetailsModal({
  listing,
  categoryLabel,
  CategoryIcon = Store,
  onClose,
}: BusinessDetailsModalProps) {
  return (
    <ListingDetailsView
      kind="business"
      listing={listing}
      categoryLabel={categoryLabel}
      CategoryIcon={CategoryIcon}
      onClose={onClose}
    />
  );
}
