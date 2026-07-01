const { DataTypes } = require('sequelize')
const sequelize = require('../config/database')

const ServiceProvider = sequelize.define('ServiceProvider', {
  id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
  name: { type: DataTypes.STRING(255), allowNull: false },
  type: { type: DataTypes.ENUM('hospital', 'independent'), allowNull: false },
  address: { type: DataTypes.TEXT },
  contact_phone: { type: DataTypes.STRING(20) },
  email: { type: DataTypes.STRING(255) },
  service_area_radius_km: { type: DataTypes.DECIMAL(6, 2), defaultValue: 50 },
  latitude: { type: DataTypes.DECIMAL(10, 8) },
  longitude: { type: DataTypes.DECIMAL(11, 8) },
  is_active: { type: DataTypes.TINYINT(1), defaultValue: 1 },
  created_by_super_admin_id: { type: DataTypes.INTEGER }
}, {
  tableName: 'service_providers',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at'
})

module.exports = ServiceProvider
