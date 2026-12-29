import express from "express";
import { authenticateToken } from "../../../../../helper/authentication.js";
import { endpointError } from "../../../../../helper/endpoint.helper.js";
import { diManager } from "../../../../../main.js";
import { OrderService } from "../../../../../modules/orders/orders.service.js";
import { uploader } from "../../../../../modules/upload/upload.js";
import { DiToken } from "../../../core/dependency-injector/service-token.js";
import { OrderType } from "../../../../../modules/orders/orders.model.js";

export const imageToVideoRoutes = express.Router();

imageToVideoRoutes.post(
    "/order/img2vid/edit/standard",
    authenticateToken,
    uploader.fields([{ name: "input_image", maxCount: 1 }]),
    async (req: any, res) => {
        try {
            const user = req.user;
            const orderService: OrderService = diManager.get(DiToken.Order);
            const userId = user.id;
            const { width, height, options } = req.body;
            const order = await orderService.createOrder(
                {
                    id: req.uuid,
                    userId,
                    width,
                    height,
                    options,
                    type: OrderType.EDIT_VIDEO_FREE,
                },
                OrderType.EDIT_VIDEO_FREE,
                user?.id,
                [`${req.uuid}_input_image.jpg`],
            );
            return res.status(200).json(order);
        } catch (err: any) {
            return endpointError(res, err);
        }
    },
);

imageToVideoRoutes.post(
    "/order/img2vid",
    authenticateToken,
    uploader.fields([{ name: "input_image", maxCount: 1 }]),
    async (req: any, res) => {
        try {
            const user = req.user;
            const orderService: OrderService = diManager.get(DiToken.Order);
            const userId = user.id;
            const { width, height, options, type } = req.body;
            const order = await orderService.createOrder(
                {
                    id: req.uuid,
                    userId,
                    width,
                    height,
                    options,
                    type,
                },
                type,
                user?.id,
                [`${req.uuid}_input_image.jpg`],
                options,
            );
            return res.status(200).json(order);
        } catch (err: any) {
            return endpointError(res, err);
        }
    },
);
