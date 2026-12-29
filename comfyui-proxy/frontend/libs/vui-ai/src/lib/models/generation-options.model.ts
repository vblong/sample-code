import { TokenType } from '../enums/token-type.enum';

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
export interface GenerationOptionTypes {
    title: string;
    options: GenerationOptions[];
}

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
export interface GenerationOptions {
    dataType: 'string' | 'number' | 'boolean';
    multiSelection: boolean;
    selector: 'flat-radio' | 'slider' | 'toggle' | 'free-text';
    tokenCost: number;
    tokenCostType: TokenType;
}
