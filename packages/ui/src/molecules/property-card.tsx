'use client';

import * as React from 'react';
import { Bath, BedDouble, CheckCircle2, Heart, MapPin, Maximize2, Scale } from 'lucide-react';
import type { PropertySummaryDto } from '@aod/types';
import { formatArea, formatCurrencyAmount, formatPricePerSqFt } from '@aod/design-system';
import { Badge } from '../atoms/primitives';
import { buttonVariants } from '../atoms/button';
import { cn } from '../lib/cn';

export interface PropertyCardProps {
  property: PropertySummaryDto;
  layout?: 'grid' | 'list';
  isFavourited?: boolean;
  isCompared?: boolean;
  onToggleFavourite?: (propertyId: string) => void;
  onToggleCompare?: (property: PropertySummaryDto) => void;
  href?: string;
  renderLink?: (href: string, children: React.ReactNode, className?: string) => React.ReactNode;
}

export function PropertyCard({
  property,
  layout = 'grid',
  isFavourited = false,
  isCompared = false,
  onToggleFavourite,
  onToggleCompare,
  href,
  renderLink,
}: PropertyCardProps) {
  const [imgError, setImgError] = React.useState(false);
  const detailHref = href || `/properties/${property.slug}`;
  const area = property.builtUpAreaSqFt ?? property.carpetAreaSqFt ?? property.plotAreaSqFt;

  const LinkWrap = ({ children, className }: { children: React.ReactNode; className?: string }) =>
    renderLink ? (
      <>{renderLink(detailHref, children, className)}</>
    ) : (
      <a href={detailHref} className={className}>
        {children}
      </a>
    );

  const isList = layout === 'list';

  return (
    <article
      className={cn(
        'group overflow-hidden rounded-xl border border-[#E5E5E5] bg-white shadow-[0_1px_3px_rgba(16,16,16,0.05)] transition-shadow duration-200 hover:shadow-[0_10px_25px_-5px_rgba(16,16,16,0.08)]',
        isList ? 'grid grid-cols-1 md:grid-cols-[300px_minmax(0,1fr)]' : 'flex flex-col',
      )}
    >
      <div className={cn('relative overflow-hidden bg-[#181818]', isList ? 'h-56 md:h-full' : 'aspect-[16/10]')}>
        <LinkWrap className="block h-full w-full">
          {property.coverImageUrl && !imgError ? (
            <img
              src={property.coverImageUrl}
              alt={property.title}
              loading="lazy"
              onError={() => setImgError(true)}
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center bg-[#181818] px-4 text-center text-xs font-medium text-white/70">
              <span>{property.propertyType.replace(/_/g, ' ')}</span>
              <span className="mt-1 text-[11px] text-white/50">{property.localityName}, {property.cityName}</span>
            </div>
          )}
        </LinkWrap>

        <div className="pointer-events-none absolute top-3 left-3 flex flex-wrap gap-1.5">
          <Badge tone="dark">{property.purpose.replace(/_/g, ' ')}</Badge>
          {property.verificationStatus === 'VERIFIED' && (
            <Badge tone="success">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Verified
            </Badge>
          )}
          {property.isSponsored && <Badge tone="warning">Sponsored</Badge>}
        </div>

        <div className="absolute top-3 right-3 flex items-center gap-1.5">
          {onToggleFavourite && (
            <button
              type="button"
              aria-label={isFavourited ? 'Remove from favourites' : 'Save to favourites'}
              onClick={() => onToggleFavourite(property.id)}
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-xs transition-colors cursor-pointer',
                isFavourited
                  ? 'border-[#991B1B] bg-[#991B1B] text-white'
                  : 'border-white/70 bg-white/95 text-[#101010] hover:border-[#101010]',
              )}
            >
              <Heart className={cn('h-4 w-4', isFavourited && 'fill-current')} />
            </button>
          )}
          {onToggleCompare && (
            <button
              type="button"
              aria-label={isCompared ? 'Remove from compare' : 'Add to compare'}
              onClick={() => onToggleCompare(property)}
              className={cn(
                'inline-flex h-8 w-8 items-center justify-center rounded-full border backdrop-blur-xs transition-colors cursor-pointer',
                isCompared
                  ? 'border-[#101010] bg-[#101010] text-white'
                  : 'border-white/70 bg-white/95 text-[#101010] hover:border-[#101010]',
              )}
            >
              <Scale className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-4">
        <div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-lg font-extrabold tracking-tight text-[#101010] tabular-nums">
              {formatCurrencyAmount(property.price, property.currency, true)}
              {property.purpose === 'RENT' || property.purpose === 'LEASE' ? (
                <span className="text-xs font-medium text-[#525252]"> /mo</span>
              ) : null}
            </span>
            <span className="text-xs font-medium text-[#525252] tabular-nums">
              {formatPricePerSqFt(property.price, area, property.currency)}
            </span>
          </div>

          <LinkWrap className="mt-1.5 block">
            <h3 className="line-clamp-1 text-base font-bold text-[#101010] transition-colors group-hover:text-[#991B1B]">
              {property.title}
            </h3>
          </LinkWrap>

          <p className="mt-1 flex items-center gap-1 text-xs font-medium text-[#525252]">
            <MapPin className="h-3.5 w-3.5 shrink-0 text-[#991B1B]" aria-hidden="true" />
            <span className="line-clamp-1">
              {property.localityName}, {property.cityName}
            </span>
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-[#E5E5E5] pt-3 text-xs font-medium text-[#101010]">
            {typeof property.bedrooms === 'number' && (
              <span className="inline-flex items-center gap-1">
                <BedDouble className="h-3.5 w-3.5 text-[#525252]" aria-hidden="true" />
                {property.bedrooms} BHK
              </span>
            )}
            {typeof property.bathrooms === 'number' && (
              <span className="inline-flex items-center gap-1">
                <Bath className="h-3.5 w-3.5 text-[#525252]" aria-hidden="true" />
                {property.bathrooms} Bath
              </span>
            )}
            {area ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Maximize2 className="h-3.5 w-3.5 text-[#525252]" aria-hidden="true" />
                {formatArea(area)}
              </span>
            ) : null}
            <Badge tone="neutral">{property.propertyType.replace(/_/g, ' ')}</Badge>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#E5E5E5] pt-3">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-[#101010]">
              {property.postedBy?.organisationName || property.postedBy?.name || property.postedByType}
            </p>
            <p className="text-[11px] text-[#525252]">
              Ref {property.referenceCode} • {property.postedByType}
            </p>
          </div>
          <LinkWrap className={buttonVariants({ size: 'sm', variant: 'outline' })}>
            View Details
          </LinkWrap>
        </div>
      </div>
    </article>
  );
}
