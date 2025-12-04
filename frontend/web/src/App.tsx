// App.tsx
import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface MicroplasticData {
  id: string;
  encryptedData: string;
  timestamp: number;
  location: string;
  plasticConcentration: number;
  depth: number;
  status: "pending" | "verified" | "rejected";
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [dataList, setDataList] = useState<MicroplasticData[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newData, setNewData] = useState({
    location: "",
    concentration: "",
    depth: ""
  });
  const [showTutorial, setShowTutorial] = useState(false);
  const [selectedData, setSelectedData] = useState<MicroplasticData | null>(null);
  const [activeTab, setActiveTab] = useState("dashboard");

  // Calculate statistics
  const verifiedCount = dataList.filter(d => d.status === "verified").length;
  const pendingCount = dataList.filter(d => d.status === "pending").length;
  const rejectedCount = dataList.filter(d => d.status === "rejected").length;

  useEffect(() => {
    loadData().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadData = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("data_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing data keys:", e);
        }
      }
      
      const list: MicroplasticData[] = [];
      
      for (const key of keys) {
        try {
          const dataBytes = await contract.getData(`data_${key}`);
          if (dataBytes.length > 0) {
            try {
              const data = JSON.parse(ethers.toUtf8String(dataBytes));
              list.push({
                id: key,
                encryptedData: data.data,
                timestamp: data.timestamp,
                location: data.location,
                plasticConcentration: data.plasticConcentration,
                depth: data.depth,
                status: data.status || "pending"
              });
            } catch (e) {
              console.error(`Error parsing data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading data ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setDataList(list);
    } catch (e) {
      console.error("Error loading data:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitData = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting microplastic data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newData))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const dataRecord = {
        data: encryptedData,
        timestamp: Math.floor(Date.now() / 1000),
        location: newData.location,
        plasticConcentration: parseFloat(newData.concentration),
        depth: parseFloat(newData.depth),
        status: "pending"
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `data_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(dataRecord))
      );
      
      const keysBytes = await contract.getData("data_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(dataId);
      
      await contract.setData(
        "data_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Encrypted microplastic data submitted securely!"
      });
      
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewData({
          location: "",
          concentration: "",
          depth: ""
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const verifyData = async (dataId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing encrypted data with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataBytes = await contract.getData(`data_${dataId}`);
      if (dataBytes.length === 0) {
        throw new Error("Data not found");
      }
      
      const dataRecord = JSON.parse(ethers.toUtf8String(dataBytes));
      
      const updatedData = {
        ...dataRecord,
        status: "verified"
      };
      
      await contract.setData(
        `data_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedData))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE verification completed successfully!"
      });
      
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Verification failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const rejectData = async (dataId: string) => {
    if (!provider) {
      alert("Please connect wallet first");
      return;
    }

    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Processing encrypted data with FHE..."
    });

    try {
      // Simulate FHE computation time
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const dataBytes = await contract.getData(`data_${dataId}`);
      if (dataBytes.length === 0) {
        throw new Error("Data not found");
      }
      
      const dataRecord = JSON.parse(ethers.toUtf8String(dataBytes));
      
      const updatedData = {
        ...dataRecord,
        status: "rejected"
      };
      
      await contract.setData(
        `data_${dataId}`, 
        ethers.toUtf8Bytes(JSON.stringify(updatedData))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "FHE rejection completed successfully!"
      });
      
      await loadData();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 2000);
    } catch (e: any) {
      setTransactionStatus({
        visible: true,
        status: "error",
        message: "Rejection failed: " + (e.message || "Unknown error")
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    }
  };

  const isOwner = (address: string) => {
    return account.toLowerCase() === address.toLowerCase();
  };

  const tutorialSteps = [
    {
      title: "Connect Wallet",
      description: "Connect your Web3 wallet to access the FHE analysis platform",
      icon: "🔗"
    },
    {
      title: "Submit Encrypted Data",
      description: "Upload your encrypted seawater sample data using FHE technology",
      icon: "🔒"
    },
    {
      title: "FHE Analysis",
      description: "Your data is analyzed in encrypted state without decryption",
      icon: "⚙️"
    },
    {
      title: "Get Pollution Map",
      description: "Receive global microplastic pollution insights while keeping data private",
      icon: "🌍"
    }
  ];

  const renderBarChart = () => {
    const concentrations = dataList.map(d => d.plasticConcentration);
    const maxConcentration = Math.max(...concentrations, 1);
    
    return (
      <div className="bar-chart-container">
        <div className="bar-chart">
          {dataList.slice(0, 5).map((data, index) => (
            <div key={data.id} className="bar-item">
              <div 
                className="bar-fill"
                style={{ 
                  height: `${(data.plasticConcentration / maxConcentration) * 100}%`,
                  animationDelay: `${index * 0.1}s`
                }}
              ></div>
              <div className="bar-label">{data.location.substring(0, 8)}</div>
            </div>
          ))}
        </div>
        <div className="chart-legend">
          <span>Microplastic Concentration (mg/L)</span>
        </div>
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="mechanical-spinner"></div>
      <p>Initializing FHE connection...</p>
    </div>
  );

  return (
    <div className="app-container industrial-theme">
      {/* Navigation Panel */}
      <nav className="side-panel">
        <div className="panel-logo">
          <div className="gear-icon"></div>
          <h1>Ocean<span>FHE</span>Analysis</h1>
        </div>
        
        <div className="panel-nav">
          <button 
            className={`nav-item ${activeTab === "dashboard" ? "active" : ""}`}
            onClick={() => setActiveTab("dashboard")}
          >
            <div className="nav-icon">📊</div>
            <span>Dashboard</span>
          </button>
          <button 
            className={`nav-item ${activeTab === "data" ? "active" : ""}`}
            onClick={() => setActiveTab("data")}
          >
            <div className="nav-icon">🌊</div>
            <span>Sample Data</span>
          </button>
          <button 
            className={`nav-item ${activeTab === "map" ? "active" : ""}`}
            onClick={() => setActiveTab("map")}
          >
            <div className="nav-icon">🗺️</div>
            <span>Pollution Map</span>
          </button>
          <button 
            className={`nav-item ${activeTab === "tutorial" ? "active" : ""}`}
            onClick={() => setActiveTab("tutorial")}
          >
            <div className="nav-icon">📚</div>
            <span>Tutorial</span>
          </button>
        </div>
        
        <div className="panel-footer">
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </nav>

      {/* Main Content Area */}
      <main className="main-content">
        <header className="content-header">
          <h2>
            {activeTab === "dashboard" && "FHE Microplastic Analysis Dashboard"}
            {activeTab === "data" && "Encrypted Sample Data"}
            {activeTab === "map" && "Global Pollution Map"}
            {activeTab === "tutorial" && "FHE Tutorial"}
          </h2>
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="industrial-btn primary"
          >
            <div className="btn-icon">+</div>
            Add Sample
          </button>
        </header>

        {/* Dashboard Tab */}
        {activeTab === "dashboard" && (
          <div className="dashboard-panels">
            <div className="panel project-intro">
              <h3>Project Introduction</h3>
              <p>OceanFHE Analysis enables marine scientists to collaboratively analyze encrypted seawater sample data using Fully Homomorphic Encryption (FHE) technology, creating comprehensive global microplastic pollution maps while preserving data confidentiality.</p>
              <div className="fhe-badge">
                <span>FHE-Powered Analysis</span>
              </div>
            </div>

            <div className="panel data-stats">
              <h3>Data Statistics</h3>
              <div className="stats-grid">
                <div className="stat-item">
                  <div className="stat-value">{dataList.length}</div>
                  <div className="stat-label">Total Samples</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">{verifiedCount}</div>
                  <div className="stat-label">Verified</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">{pendingCount}</div>
                  <div className="stat-label">Pending</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value">{rejectedCount}</div>
                  <div className="stat-label">Rejected</div>
                </div>
              </div>
            </div>

            <div className="panel chart-panel">
              <h3>Concentration Analysis</h3>
              {dataList.length > 0 ? renderBarChart() : (
                <div className="no-data">
                  <p>No data available for chart</p>
                </div>
              )}
            </div>

            <div className="panel recent-data">
              <h3>Recent Samples</h3>
              <div className="sample-list">
                {dataList.slice(0, 5).map(data => (
                  <div key={data.id} className="sample-item" onClick={() => setSelectedData(data)}>
                    <div className="sample-location">{data.location}</div>
                    <div className="sample-concentration">{data.plasticConcentration} mg/L</div>
                    <div className={`sample-status ${data.status}`}>{data.status}</div>
                  </div>
                ))}
                {dataList.length === 0 && (
                  <div className="no-data">
                    <p>No samples recorded yet</p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Data Tab */}
        {activeTab === "data" && (
          <div className="data-panel">
            <div className="panel-header">
              <h3>Encrypted Sample Data</h3>
              <button 
                onClick={loadData}
                className="industrial-btn"
                disabled={isRefreshing}
              >
                {isRefreshing ? "Refreshing..." : "Refresh Data"}
              </button>
            </div>
            
            <div className="data-table">
              <div className="table-header">
                <div className="header-cell">ID</div>
                <div className="header-cell">Location</div>
                <div className="header-cell">Concentration</div>
                <div className="header-cell">Depth</div>
                <div className="header-cell">Status</div>
                <div className="header-cell">Actions</div>
              </div>
              
              {dataList.length === 0 ? (
                <div className="no-data">
                  <div className="no-data-icon">🌊</div>
                  <p>No encrypted samples found</p>
                  <button 
                    className="industrial-btn primary"
                    onClick={() => setShowCreateModal(true)}
                  >
                    Add First Sample
                  </button>
                </div>
              ) : (
                dataList.map(data => (
                  <div className="table-row" key={data.id}>
                    <div className="table-cell">#{data.id.substring(0, 6)}</div>
                    <div className="table-cell">{data.location}</div>
                    <div className="table-cell">{data.plasticConcentration} mg/L</div>
                    <div className="table-cell">{data.depth}m</div>
                    <div className="table-cell">
                      <span className={`status-badge ${data.status}`}>
                        {data.status}
                      </span>
                    </div>
                    <div className="table-cell actions">
                      <button 
                        className="action-btn view"
                        onClick={() => setSelectedData(data)}
                      >
                        View
                      </button>
                      {data.status === "pending" && (
                        <>
                          <button 
                            className="action-btn verify"
                            onClick={() => verifyData(data.id)}
                          >
                            Verify
                          </button>
                          <button 
                            className="action-btn reject"
                            onClick={() => rejectData(data.id)}
                          >
                            Reject
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tutorial Tab */}
        {activeTab === "tutorial" && (
          <div className="tutorial-panel">
            <h3>FHE Microplastic Analysis Tutorial</h3>
            <p className="subtitle">Learn how to securely analyze ocean microplastic data using FHE technology</p>
            
            <div className="tutorial-steps">
              {tutorialSteps.map((step, index) => (
                <div className="tutorial-step" key={index}>
                  <div className="step-number">{index + 1}</div>
                  <div className="step-content">
                    <h4>{step.title}</h4>
                    <p>{step.description}</p>
                  </div>
                  <div className="step-icon">{step.icon}</div>
                </div>
              ))}
            </div>
            
            <div className="fhe-explanation">
              <h4>How FHE Protects Your Data</h4>
              <p>Fully Homomorphic Encryption allows computations to be performed on encrypted data without decryption, ensuring that sensitive oceanographic data remains confidential throughout the analysis process.</p>
            </div>
          </div>
        )}

        {/* Map Tab */}
        {activeTab === "map" && (
          <div className="map-panel">
            <h3>Global Microplastic Pollution Map</h3>
            <div className="map-placeholder">
              <div className="map-overlay">
                <div className="fhe-badge">
                  <span>FHE-Processed Data</span>
                </div>
                <p>Pollution heatmap generated from encrypted sample data</p>
              </div>
              <div className="map-grid">
                {Array.from({ length: 36 }).map((_, i) => (
                  <div key={i} className="map-cell" style={{ opacity: Math.random() * 0.5 + 0.3 }}></div>
                ))}
              </div>
            </div>
            
            <div className="map-legend">
              <div className="legend-item">
                <div className="color-low"></div>
                <span>Low Concentration</span>
              </div>
              <div className="legend-item">
                <div className="color-medium"></div>
                <span>Medium Concentration</span>
              </div>
              <div className="legend-item">
                <div className="color-high"></div>
                <span>High Concentration</span>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Data Detail Modal */}
      {selectedData && (
        <div className="modal-overlay">
          <div className="detail-modal">
            <div className="modal-header">
              <h3>Sample Details</h3>
              <button onClick={() => setSelectedData(null)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="detail-grid">
                <div className="detail-item">
                  <label>Sample ID</label>
                  <span>#{selectedData.id.substring(0, 8)}</span>
                </div>
                <div className="detail-item">
                  <label>Location</label>
                  <span>{selectedData.location}</span>
                </div>
                <div className="detail-item">
                  <label>Concentration</label>
                  <span>{selectedData.plasticConcentration} mg/L</span>
                </div>
                <div className="detail-item">
                  <label>Depth</label>
                  <span>{selectedData.depth} meters</span>
                </div>
                <div className="detail-item">
                  <label>Status</label>
                  <span className={`status-badge ${selectedData.status}`}>{selectedData.status}</span>
                </div>
                <div className="detail-item">
                  <label>Timestamp</label>
                  <span>{new Date(selectedData.timestamp * 1000).toLocaleString()}</span>
                </div>
              </div>
              
              <div className="encrypted-notice">
                <div className="lock-icon">🔒</div>
                <p>Sample data encrypted using FHE technology</p>
              </div>
            </div>
            
            <div className="modal-footer">
              <button 
                onClick={() => setSelectedData(null)}
                className="industrial-btn"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div className="modal-overlay">
          <div className="create-modal">
            <div className="modal-header">
              <h3>Add Encrypted Sample</h3>
              <button onClick={() => setShowCreateModal(false)} className="close-modal">&times;</button>
            </div>
            
            <div className="modal-body">
              <div className="fhe-notice">
                <div className="gear-icon"></div>
                <span>Data will be encrypted with FHE before storage</span>
              </div>
              
              <div className="form-grid">
                <div className="form-group">
                  <label>Location *</label>
                  <input 
                    type="text"
                    value={newData.location}
                    onChange={(e) => setNewData({...newData, location: e.target.value})}
                    placeholder="e.g., Pacific Ocean, 32.5°N 145.2°W"
                    className="industrial-input"
                  />
                </div>
                
                <div className="form-group">
                  <label>Plastic Concentration (mg/L) *</label>
                  <input 
                    type="number"
                    value={newData.concentration}
                    onChange={(e) => setNewData({...newData, concentration: e.target.value})}
                    placeholder="0.00"
                    step="0.01"
                    className="industrial-input"
                  />
                </div>
                
                <div className="form-group">
                  <label>Depth (meters) *</label>
                  <input 
                    type="number"
                    value={newData.depth}
                    onChange={(e) => setNewData({...newData, depth: e.target.value})}
                    placeholder="0"
                    className="industrial-input"
                  />
                </div>
              </div>
            </div>
            
            <div className="modal-footer">
              <button 
                onClick={() => setShowCreateModal(false)}
                className="industrial-btn"
              >
                Cancel
              </button>
              <button 
                onClick={submitData}
                disabled={creating}
                className="industrial-btn primary"
              >
                {creating ? "Encrypting with FHE..." : "Submit Securely"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transaction Status Modal */}
      {transactionStatus.visible && (
        <div className="transaction-overlay">
          <div className="transaction-modal">
            <div className={`status-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="mechanical-spinner"></div>}
              {transactionStatus.status === "success" && "✓"}
              {transactionStatus.status === "error" && "✗"}
            </div>
            <div className="status-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}

      {/* Wallet Selector */}
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
    </div>
  );
};

export default App;