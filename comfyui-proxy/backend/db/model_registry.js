import { defineAiModel } from "../modules/ai-model/ai-model.model.js";
import { defineKolModel } from "../modules/kol-model/kol-model.model.js";
import { defineKolPost } from "../modules/kol-post/kol-post.model.js";
import { defineKolPostContent } from "../modules/kol-post-content/kol-post-content.model.js";
import { defineModelOption } from "../modules/model-option/model-option.model.js";
import { defineOption } from "../modules/option/option.model.js";
import { defineOrder } from "../modules/orders/orders.model.js";
import { definePurchase } from "../modules/purchase/purchase.model.js";
import { defineUser } from "../modules/user/user.model.js";
import { definePayment } from "../src/modules/payments/payment.model.js";
import { definePriceBundle } from "../src/modules/pricing/price-bundle.model.js";
import { defineAppSetting } from "../src/modules/settings/app-setting.model.js";
import { defineTask } from "../src/modules/task/task.model.js";
import { defineTaskOptionImage } from "../src/modules/task/task-option-image.model.js";
import {
  defineNodeClass,
  defineOrderInput,
  defineOrderOutput,
  defineWorkflow,
} from "../src/modules/workflow/workflow.model.js";
import { sequelize } from "./sequelize.js";

// export let Order = null;
export let User = null;
export let Purchase = null;
export let PriceBundle = null;
export let Payment = null;
export let AppSetting = null;
export let AiModel = null;
export let Option = null;
export let ModelOption = null;
export let KolModel = null;
export let KolPost = null;
export let KolPostContent = null;

export function registerModels() {
  defineOrder(sequelize);
  User = defineUser(sequelize);
  Purchase = definePurchase(sequelize);
  PriceBundle = definePriceBundle(sequelize);
  Payment = definePayment(sequelize);
  AppSetting = defineAppSetting(sequelize);
  AiModel = defineAiModel(sequelize);
  Option = defineOption(sequelize);
  ModelOption = defineModelOption(sequelize);
  KolModel = defineKolModel(sequelize);
  KolPost = defineKolPost(sequelize);
  KolPostContent = defineKolPostContent(sequelize);
  defineWorkflow(sequelize);
  defineNodeClass(sequelize);
  defineOrderInput(sequelize);
  defineOrderOutput(sequelize);
  defineTask(sequelize);
  defineTaskOptionImage(sequelize);

  //   // Associations
  //   User.hasMany(Studio, { foreignKey: "createdBy" });
  //   Studio.belongsTo(User, { foreignKey: "createdBy" });
  //   Studio.hasMany(ServiceCatalog, { foreignKey: "studioId" });
  //   ServiceCatalog.belongsTo(Studio, { foreignKey: "studioId" });
  //   ServiceCatalog.hasMany(ServiceGroup, { foreignKey: "serviceCatalogId" });
  //   ServiceGroup.belongsTo(ServiceCatalog, { foreignKey: "serviceCatalogId" });
  //   ServiceGroup.hasMany(Service, { foreignKey: "serviceGroupId" });
  //   Service.belongsTo(ServiceGroup, { foreignKey: "serviceGroupId" });
  //   User.hasMany(Service, { foreignKey: "createdBy" });
  //   Service.belongsTo(User, { foreignKey: "createdBy" });
  //   User.hasMany(Booking, { foreignKey: "createdBy" });
  //   Booking.belongsTo(User, { foreignKey: "createdBy" });
  //   User.hasMany(Booking, { foreignKey: "employeeId" });
  //   Booking.belongsTo(User, { foreignKey: "employeeId" });
  //   Booking.hasMany(BookingService, { foreignKey: "bookingId" });
  //   BookingService.belongsTo(Booking, { foreignKey: "bookingId" });
  //   Service.hasMany(BookingService, { foreignKey: "serviceId" });
  //   BookingService.belongsTo(Service, { foreignKey: "serviceId" });
  //   Service.hasMany(EmployeeService, { foreignKey: "serviceId" });
  //   EmployeeService.belongsTo(Service, { foreignKey: "serviceId" });
  //   User.hasMany(EmployeeService, { foreignKey: "employeeId" });
  //   EmployeeService.belongsTo(User, { foreignKey: "employeeId" });
  //   Service.hasMany(ServiceExtra, { foreignKey: "serviceId" });
  //   ServiceExtra.belongsTo(Service, { foreignKey: "serviceId" });
  //   User.hasMany(ServiceExtra, { foreignKey: "createdBy" });
  //   ServiceExtra.belongsTo(User, { foreignKey: "createdBy" });
}
