export interface Option {
  isPremium: boolean;
  name: string;
  prompt?: string;
  selected?: boolean;
}
export interface OptionCatalog {
  name: string;
  prefix: string;
  suffix: string;
  options: Option[];
  selected?: boolean;
}

export enum OptionCatalogCategory {
  Style,
}
