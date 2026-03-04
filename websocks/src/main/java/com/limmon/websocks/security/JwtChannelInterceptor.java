package com.limmon.websocks.security;

import org.springframework.messaging.Message;
import org.springframework.messaging.MessageChannel;
import org.springframework.messaging.simp.stomp.StompCommand;
import org.springframework.messaging.simp.stomp.StompHeaderAccessor;
import org.springframework.messaging.support.ChannelInterceptor;
import org.springframework.messaging.support.MessageHeaderAccessor;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.stereotype.Component;

import java.util.List;

@Component
public class JwtChannelInterceptor implements ChannelInterceptor {

    private final JwtUtil jwtUtil;
    private final CustomUserDetailsService userDetailsService;

    public JwtChannelInterceptor(JwtUtil jwtUtil, CustomUserDetailsService userDetailsService) {
        this.jwtUtil = jwtUtil;
        this.userDetailsService = userDetailsService;
    }

    @Override
    public Message<?> preSend(Message<?> message, MessageChannel channel) {
        StompHeaderAccessor accessor = MessageHeaderAccessor.getAccessor(message, StompHeaderAccessor.class);

        if (accessor != null && StompCommand.CONNECT.equals(accessor.getCommand())) {
            // Extract the JWT from the generic "Authorization" header sent by the STOMP
            // client
            List<String> authorization = accessor.getNativeHeader("Authorization");

            if (authorization != null && !authorization.isEmpty()) {
                String authHeader = authorization.get(0);
                if (authHeader.startsWith("Bearer ")) {
                    String jwt = authHeader.substring(7);
                    String username;

                    try {
                        username = jwtUtil.extractUsername(jwt);
                        if (username != null) {
                            UserDetails userDetails = userDetailsService.loadUserByUsername(username);

                            if (jwtUtil.isTokenValid(jwt, userDetails)) {
                                UsernamePasswordAuthenticationToken authToken = new UsernamePasswordAuthenticationToken(
                                        userDetails,
                                        null,
                                        userDetails.getAuthorities());
                                // This sets the Principal on the WebSocket session natively!
                                accessor.setUser(authToken);
                            } else {
                                throw new IllegalArgumentException("Invalid JWT token");
                            }
                        }
                    } catch (Exception e) {
                        System.err.println("STOMP Authentication Error: " + e.getMessage());
                        throw new IllegalArgumentException("STOMP Authentication failed: " + e.getMessage());
                    }
                } else {
                    throw new IllegalArgumentException("Invalid Authorization scheme, expected Bearer");
                }
            } else {
                throw new IllegalArgumentException("Missing Authorization header for CONNECT");
            }
        }

        return message;
    }
}
