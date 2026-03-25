/**
 * `zen marketplace` command group.
 *
 * Currently supports `zen marketplace publish` to submit an agent template
 * to the ZenAgent marketplace for review.
 *
 * TODO: implement in Sprint 1
 */

export interface MarketplacePublishOptions {
  /** Path to the marketplace template manifest. Defaults to ./marketplace.json. */
  manifest?: string;
  /** Skip confirmation prompt. */
  yes?: boolean;
}

/**
 * Execute `zen marketplace publish`.
 *
 * Validates the template metadata and submits the bundle for marketplace review.
 *
 * TODO: implement in Sprint 1
 */
export async function runMarketplacePublish(_options: MarketplacePublishOptions): Promise<void> {
  // TODO: implement in Sprint 1
  throw new Error('Not implemented');
}
