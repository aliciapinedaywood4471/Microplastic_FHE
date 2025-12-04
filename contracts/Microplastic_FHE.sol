// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract Microplastic_FHE is SepoliaConfig {
    struct EncryptedSample {
        uint256 id;
        euint32 encryptedMicroplasticCount;
        euint32 encryptedLocationLat;
        euint32 encryptedLocationLong;
        euint32 encryptedDepth;
        uint256 timestamp;
    }
    
    struct DecryptedSample {
        uint32 microplasticCount;
        string locationLat;
        string locationLong;
        string depth;
        bool isRevealed;
    }

    uint256 public sampleCount;
    mapping(uint256 => EncryptedSample) public encryptedSamples;
    mapping(uint256 => DecryptedSample) public decryptedSamples;
    
    mapping(string => euint32) private encryptedRegionCount;
    string[] private regionList;
    
    mapping(uint256 => uint256) private requestToSampleId;
    
    event SampleSubmitted(uint256 indexed id, uint256 timestamp);
    event DecryptionRequested(uint256 indexed id);
    event SampleDecrypted(uint256 indexed id);
    
    modifier onlyResearcher(uint256 sampleId) {
        _;
    }
    
    function submitEncryptedSample(
        euint32 encryptedMicroplasticCount,
        euint32 encryptedLocationLat,
        euint32 encryptedLocationLong,
        euint32 encryptedDepth
    ) public {
        sampleCount += 1;
        uint256 newId = sampleCount;
        
        encryptedSamples[newId] = EncryptedSample({
            id: newId,
            encryptedMicroplasticCount: encryptedMicroplasticCount,
            encryptedLocationLat: encryptedLocationLat,
            encryptedLocationLong: encryptedLocationLong,
            encryptedDepth: encryptedDepth,
            timestamp: block.timestamp
        });
        
        decryptedSamples[newId] = DecryptedSample({
            microplasticCount: 0,
            locationLat: "",
            locationLong: "",
            depth: "",
            isRevealed: false
        });
        
        emit SampleSubmitted(newId, block.timestamp);
    }
    
    function requestSampleDecryption(uint256 sampleId) public onlyResearcher(sampleId) {
        EncryptedSample storage sample = encryptedSamples[sampleId];
        require(!decryptedSamples[sampleId].isRevealed, "Already decrypted");
        
        bytes32[] memory ciphertexts = new bytes32[](4);
        ciphertexts[0] = FHE.toBytes32(sample.encryptedMicroplasticCount);
        ciphertexts[1] = FHE.toBytes32(sample.encryptedLocationLat);
        ciphertexts[2] = FHE.toBytes32(sample.encryptedLocationLong);
        ciphertexts[3] = FHE.toBytes32(sample.encryptedDepth);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptSample.selector);
        requestToSampleId[reqId] = sampleId;
        
        emit DecryptionRequested(sampleId);
    }
    
    function decryptSample(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 sampleId = requestToSampleId[requestId];
        require(sampleId != 0, "Invalid request");
        
        EncryptedSample storage eSample = encryptedSamples[sampleId];
        DecryptedSample storage dSample = decryptedSamples[sampleId];
        require(!dSample.isRevealed, "Already decrypted");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        (uint32 count, string memory lat, string memory long, string memory depth) = 
            abi.decode(cleartexts, (uint32, string, string, string));
        
        dSample.microplasticCount = count;
        dSample.locationLat = lat;
        dSample.locationLong = long;
        dSample.depth = depth;
        dSample.isRevealed = true;
        
        string memory region = determineRegion(lat, long);
        if (FHE.isInitialized(encryptedRegionCount[region]) == false) {
            encryptedRegionCount[region] = FHE.asEuint32(0);
            regionList.push(region);
        }
        encryptedRegionCount[region] = FHE.add(
            encryptedRegionCount[region], 
            FHE.asEuint32(1)
        );
        
        emit SampleDecrypted(sampleId);
    }
    
    function getDecryptedSample(uint256 sampleId) public view returns (
        uint32 microplasticCount,
        string memory locationLat,
        string memory locationLong,
        string memory depth,
        bool isRevealed
    ) {
        DecryptedSample storage d = decryptedSamples[sampleId];
        return (d.microplasticCount, d.locationLat, d.locationLong, d.depth, d.isRevealed);
    }
    
    function getEncryptedRegionCount(string memory region) public view returns (euint32) {
        return encryptedRegionCount[region];
    }
    
    function requestRegionCountDecryption(string memory region) public {
        euint32 count = encryptedRegionCount[region];
        require(FHE.isInitialized(count), "Region not found");
        
        bytes32[] memory ciphertexts = new bytes32[](1);
        ciphertexts[0] = FHE.toBytes32(count);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptRegionCount.selector);
        requestToSampleId[reqId] = bytes32ToUint(keccak256(abi.encodePacked(region)));
    }
    
    function decryptRegionCount(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 regionHash = requestToSampleId[requestId];
        string memory region = getRegionFromHash(regionHash);
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        uint32 count = abi.decode(cleartexts, (uint32));
    }
    
    function determineRegion(string memory lat, string memory long) private pure returns (string memory) {
        return "Global";
    }
    
    function bytes32ToUint(bytes32 b) private pure returns (uint256) {
        return uint256(b);
    }
    
    function getRegionFromHash(uint256 hash) private view returns (string memory) {
        for (uint i = 0; i < regionList.length; i++) {
            if (bytes32ToUint(keccak256(abi.encodePacked(regionList[i]))) == hash) {
                return regionList[i];
            }
        }
        revert("Region not found");
    }
}