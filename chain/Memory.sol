// SPDX-License-Identifier: ISC
pragma solidity 0.8.30;

contract Memory {
    address public immutable writer = msg.sender;
    mapping(bytes32 => bytes32) public result;
    event Recorded(bytes32 indexed fingerprint, bytes32 digest, bytes32[] parents);

    function record(bytes32 id, bytes32 digest, bytes32[] calldata parents) external {
        require(msg.sender == writer, "writer only");
        require(id != 0 && digest != 0 && result[id] == 0, "invalid or duplicate");
        require(parents.length == 0 || (parents.length >= 2 && parents.length <= 4), "arity");
        for (uint i; i < parents.length; ++i) {
            require(result[parents[i]] != 0, "missing parent");
            for (uint j; j < i; ++j) require(parents[i] != parents[j], "duplicate parent");
        }
        result[id] = digest;
        emit Recorded(id, digest, parents);
    }
}
