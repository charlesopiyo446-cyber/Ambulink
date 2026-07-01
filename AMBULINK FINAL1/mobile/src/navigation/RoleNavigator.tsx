import React from 'react';
import {useSelector} from 'react-redux';
import {RootState} from '../redux/store';
import ClientNavigator from './ClientNavigator';
import DriverNavigator from './DriverNavigator';
import AdminNavigator from './AdminNavigator';
import FleetNavigator from './FleetNavigator';
import ReportAnalystNavigator from './ReportAnalystNavigator';

const RoleNavigator: React.FC = () => {
  const user = useSelector((state: RootState) => state.auth.user);

  if (!user) {
    return null;
  }

  switch (user.role) {
    case 'client':
      return <ClientNavigator />;
    // dispatcher operates the same request flows as a client (booking / my-requests /
    // track), creating requests on behalf of callers — mirrors the web dispatcher routes.
    case 'dispatcher':
      return <ClientNavigator />;
    case 'driver':
      return <DriverNavigator />;
    case 'hospital_admin':
    case 'hospital_sysadmin':
      return <AdminNavigator />;
    case 'fleet_manager':
      return <FleetNavigator />;
    case 'report_analyst':
      return <ReportAnalystNavigator />;
    case 'super_admin':
      return <AdminNavigator />;
    default:
      return null;
  }
};

export default RoleNavigator;
