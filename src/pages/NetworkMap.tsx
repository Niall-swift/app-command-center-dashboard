import React from 'react';
import NetworkMap from '@/components/network/NetworkMap';

const NetworkMapPage: React.FC = () => {
  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <NetworkMap />
    </div>
  );
};

export default NetworkMapPage;
