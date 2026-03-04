
package com.limmon.websocks.config;

import com.limmon.websocks.entity.User;
import com.limmon.websocks.repository.UserRepository;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class SeedConfig {

    @Bean
    public CommandLineRunner seedDatabase(UserRepository userRepository, PasswordEncoder passwordEncoder) {
        return args -> {
            if (userRepository.count() == 0) {
                userRepository.save(new User("alice", passwordEncoder.encode("password")));
                userRepository.save(new User("bob", passwordEncoder.encode("password")));
                userRepository.save(new User("charlie", passwordEncoder.encode("password")));
                System.out.println("Seeded database with test users: alice, bob, charlie (password: 'password')");
            }
        };
    }
}
