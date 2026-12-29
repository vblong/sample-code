import { FlatRadio, SystemInfo } from '@vui/ui';
import { TokenType } from '../../../enums/token-type.enum';
import { GenerationOptions } from '../../../models/generation-options.model';

/**
 * @deprecated Part of the legacy video generation page. Delete it with the other legacy frontend
 * code (TODO "Remove the deprecated legacy frontend code").
 */
export function getVideoGenerationOptions(systemInfo: SystemInfo) {
    const generationTasks: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: 'Edit',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 0,
                tokenCostType: TokenType.FREE,
            },
        },
    ];
    const generationModes: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: 'Standard',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: systemInfo.videoEditStandardCost,
                tokenCostType: TokenType.FREE,
            },
        },
        {
            id: 2,
            title: 'Premium',
            topRightIcon: 'diamond',
            topRightIconType: 'material',
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: systemInfo.videoEditPremiumCost,
                tokenCostType: TokenType.PREMIUM,
            },
        },
    ];

    const generationAspectRatios: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: '1:1',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 0,
                tokenCostType: TokenType.FREE,
            },
        },
        {
            id: 2,
            title: '16:9',
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 0,
                tokenCostType: TokenType.FREE,
            },
        },
        {
            id: 3,
            title: '9:16',
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 0,
                tokenCostType: TokenType.FREE,
            },
        },
    ];

    const generationDurations: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: '5 seconds',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: systemInfo.video5SecCost,
                tokenCostType: TokenType.FREE,
            },
        },
    ];

    const generationResolution: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: '480p',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 0,
                tokenCostType: TokenType.FREE,
            },
        },
        {
            id: 2,
            title: '720p',
            topRightIcon: 'diamond',
            topRightIconType: 'material',
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: 75,
                tokenCostType: TokenType.PREMIUM,
            },
        },
    ];
    const generationQuality: FlatRadio<GenerationOptions>[] = [
        {
            id: 1,
            title: 'SD',
            active: true,
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: systemInfo.video480Cost,
                tokenCostType: TokenType.FREE,
            },
        },
        {
            id: 2,
            title: 'HD',
            topRightIcon: 'diamond',
            topRightIconType: 'material',
            data: {
                dataType: 'string',
                multiSelection: false,
                selector: 'flat-radio',
                tokenCost: systemInfo.video720Cost,
                tokenCostType: TokenType.PREMIUM,
            },
        },
    ];
    return {
        generationTasks,
        generationModes,
        generationAspectRatios,
        generationDurations,
        generationResolution,
        generationQuality,
    };
}
