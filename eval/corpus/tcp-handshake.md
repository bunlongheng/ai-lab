# The TCP Three-Way Handshake

Before two hosts exchange data over TCP, they run a three-way handshake to
agree on starting sequence numbers and confirm both sides can send and
receive. The client sends a SYN packet with an initial sequence number, the
server replies with a SYN-ACK that acknowledges the client's number and
carries its own, and the client finishes with an ACK that acknowledges the
server's number.

Only after all three packets complete is the connection considered
established and ready to carry application data. This handshake is also why
a half-open connection, where one side thinks a connection is live and the
other has dropped it, can happen and needs to be cleaned up by timeouts or
keepalive packets, since a lost final ACK leaves the server side stuck open.
