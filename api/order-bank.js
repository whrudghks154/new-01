const { createOrder } = require("./_lib/order");

module.exports = (req, res) => createOrder(req, res, "bank");
